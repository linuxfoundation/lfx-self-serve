// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  ALLOWED_FILE_TYPES,
  COMMITTEE_INVITE_ACCOUNT_RECONCILE_MAX_ITEMS,
  DOCUMENT_DELETE_TYPES,
  COMMITTEE_DOCUMENT_NAME_MAX_LENGTH,
  DOCUMENT_UPDATE_TYPES,
  MEMBER_IMPORT_BULK_CHUNK_SIZE_MAX,
  MEMBER_NAME_LOOKUP_MAX_EMAILS,
} from '@lfx-one/shared/constants';
import { MeetingVisibility } from '@lfx-one/shared/enums';
import {
  AcceptCommitteeInviteRequest,
  CommitteeCreateData,
  CommitteeInviteAccountReconcileResponse,
  CommitteeMemberAccountLookupResponse,
  CommitteeMemberNameLookupResponse,
  CommitteeOrganizationReference,
  CommitteeUpdateData,
  CreateCommitteeDocumentRequest,
  CreateCommitteeInviteRequest,
  CreateCommitteeMemberRequest,
  CreateCommitteeJoinApplicationRequest,
  ProjectDocumentType,
  ApproveCommitteeJoinApplicationRequest,
  RejectCommitteeJoinApplicationRequest,
  UploadCommitteeDocumentRequest,
} from '@lfx-one/shared/interfaces';
import { canViewCommitteeRoster, isEmailShape, isFileTypeAllowed, isSafeUploadFileName, isUuid } from '@lfx-one/shared/utils';
import { NextFunction, Request, Response } from 'express';
import { Readable } from 'node:stream';
import { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { pipeline } from 'node:stream/promises';

import { AuthorizationError, ResourceNotFoundError, ServiceValidationError } from '../errors';
import { assertCommitteeWrite } from '../helpers/committee-write-access.helper';
import { contentDispositionAttachment } from '../helpers/content-disposition.helper';
import { parseDocumentUpdateRequest } from '../helpers/document-update.helper';
import { markViewerFormationManagers } from '../helpers/formation-team-groups.helper';
import { markFormationTeamManagers } from '../helpers/formation-team-roster.helper';
import { buildVCalendar, fetchAllMeetingPages, meetingsToVEvents } from '../helpers/ics.helper';
import { getStringQueryParam, validateFoundationUidParameter } from '../helpers/validation.helper';
import { GroupsEngagementStatsService } from '../services/groups-engagement-stats.service';
import { logger } from '../services/logger.service';
import { getEffectiveEmail } from '../utils/auth-helper';
import { CommitteeMemberNameLookupService } from '../services/committee-member-name-lookup.service';
import { AccessCheckService } from '../services/access-check.service';
import { CommitteeService } from '../services/committee.service';
import { MeetingService } from '../services/meeting.service';
import { NatsService } from '../services/nats.service';
import { ProjectService } from '../services/project.service';
import { generateM2MToken } from '../utils/m2m-token.util';

const FOLDER_UID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Controller for handling committee HTTP requests
 */
export class CommitteeController {
  private committeeService: CommitteeService = new CommitteeService();
  private readonly natsService = new NatsService();
  private meetingService: MeetingService = new MeetingService();
  private committeeMemberNameLookupService: CommitteeMemberNameLookupService = new CommitteeMemberNameLookupService();
  private groupsEngagementStatsService: GroupsEngagementStatsService = new GroupsEngagementStatsService();
  private readonly accessCheckService = new AccessCheckService();
  private readonly projectService = new ProjectService();

  /**
   * GET /committees
   */
  public async getCommittees(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_committees', {
      query_params: logger.sanitize(req.query as Record<string, any>),
    });

    try {
      const committees = await this.committeeService.getCommittees(req, req.query);
      // The Groups pages read a project's listing; group pickers share it, so they pay the one team check too.
      const isProjectListing = typeof req.query['tags'] === 'string' && req.query['tags'].startsWith('project_uid:');
      const data = isProjectListing ? await markViewerFormationManagers(req, this.accessCheckService, this.projectService, committees) : committees;

      logger.success(req, 'get_committees', startTime, {
        committee_count: data.length,
      });

      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /committees/count
   */
  public async getCommitteesCount(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_committees_count', {
      query_params: logger.sanitize(req.query as Record<string, any>),
    });

    try {
      const count = await this.committeeService.getCommitteesCount(req, req.query);

      logger.success(req, 'get_committees_count', startTime, {
        count,
      });

      res.json({ count });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /committees/engagement-stats
   * Groups dashboard rollup for the caller's visible set (Active Members, Meetings This Month).
   * active_members reads live from the LFXV2-1705 dbt engagement model; meetings_this_month stays
   * null pending a calendar-month data source — see GroupsEngagementStatsService.
   */
  public async getGroupsEngagementStats(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_groups_engagement_stats', {});

    try {
      const stats = await this.groupsEngagementStatsService.getEngagementStats(req);

      logger.success(req, 'get_groups_engagement_stats', startTime, {
        active_members: stats.active_members,
        meetings_this_month: stats.meetings_this_month,
      });

      res.json(stats);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /committees/my-committees
   * Returns committees the current user is a member of, with their role in each.
   */
  public async getMyCommittees(req: Request, res: Response, next: NextFunction): Promise<void> {
    const projectUid = req.query['project_uid'] as string | undefined;
    const foundationUidParam = req.query['foundation_uid'];
    if (!validateFoundationUidParameter(foundationUidParam, req, next, { operation: 'get_my_committees' })) {
      return;
    }
    const foundationUid = foundationUidParam;
    const startTime = logger.startOperation(req, 'get_my_committees', { project_uid: projectUid, foundation_uid: foundationUid });

    try {
      const memberships = await this.committeeService.getMyCommittees(req, projectUid, foundationUid);
      const myCommittees = await markViewerFormationManagers(req, this.accessCheckService, this.projectService, memberships);

      logger.success(req, 'get_my_committees', startTime, {
        committee_count: myCommittees.length,
      });

      res.json(myCommittees);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /committees/my-committee-uids
   * Lightweight alternative to /my-committees — returns only the UIDs the caller is a member of.
   * Skips committee detail fetches and project enrichment; use when only set-membership checks are needed.
   */
  public async getMyCommitteeUids(req: Request, res: Response, next: NextFunction): Promise<void> {
    const projectUid = req.query['project_uid'] as string | undefined;
    const startTime = logger.startOperation(req, 'get_my_committee_uids', { project_uid: projectUid });

    try {
      const uids = await this.committeeService.getMyCommitteeUids(req, projectUid);

      logger.success(req, 'get_my_committee_uids', startTime, { uid_count: uids.size });
      res.json([...uids].sort());
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /committees/:id
   */
  public async getCommitteeById(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'get_committee_by_id', {
      committee_id: id,
    });

    try {
      // Check if the committee ID is provided
      if (!id) {
        // Create a validation error
        const validationError = ServiceValidationError.forField('id', 'Committee ID is required', {
          operation: 'get_committee_by_id',
          service: 'committee_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Vanity `/groups/<sso_group_name>` URLs land here with a slug, not a UID. Resolve first so
      // Heimdall's `committee:{uid}#viewer` check hits the object that actually has tuples
      // (GH-2072). UUIDs pass through unchanged.
      const committeeUid = await this.committeeService.resolveCommitteeUid(req, id, {
        operation: 'get_committee_by_id',
        service: 'committee_controller',
        path: req.path,
      });

      // Get the committee by ID — include caller membership so the UI can render
      // visitor / member / chair states without a second round-trip, enrich with
      // project metadata so the detail page's Parent Project link can resolve project_uid
      // -> project_slug for navigation, include inherited (parent-project) permissions
      // so the members roster can label foundation-level managers correctly (LFXV2-2059),
      // and include mailing-list status (upstream does not reliably populate
      // has_mailing_list on this endpoint — LFXV2-2914).
      const committee = await this.committeeService.getCommitteeById(req, committeeUid, {
        includeMembership: true,
        includeProjectMetadata: true,
        includeInheritedPermissions: true,
        includeMailingListStatus: true,
        includeAuditor: req.query['auditor'] === 'true',
        strictWriter: req.query['strict_writer'] === 'true',
      });

      // Log the success
      logger.success(req, 'get_committee_by_id', startTime, {
        committee_id: committeeUid,
        committee_category: committee.category,
      });

      // Send the committee data to the client
      res.json(committee);
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * POST /committees
   */
  public async createCommittee(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'create_committee', {
      committee_data: logger.sanitize(req.body),
    });

    try {
      const committeeData: CommitteeCreateData = req.body;
      // Create the committee
      const newCommittee = await this.committeeService.createCommittee(req, committeeData);

      // Log the success
      logger.success(req, 'create_committee', startTime, {
        committee_id: newCommittee.uid,
        committee_category: newCommittee.category,
      });

      // Send the new committee data to the client
      res.status(201).json(newCommittee);
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * PUT /committees/:id
   */
  public async updateCommittee(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'update_committee', {
      committee_id: id,
      update_data: logger.sanitize(req.body),
    });

    try {
      // Check if the committee ID is provided
      if (!id) {
        // Create a validation error
        const validationError = ServiceValidationError.forField('id', 'Committee ID is required', {
          operation: 'update_committee',
          service: 'committee_controller',
          path: req.path,
        });

        // Send the validation error to the next middleware
        next(validationError);
        return;
      }

      // Get the update data
      const updateData: CommitteeUpdateData = req.body;

      // Update the committee
      const updatedCommittee = await this.committeeService.updateCommittee(req, id, updateData);

      // Log the success
      logger.success(req, 'update_committee', startTime, {
        committee_id: id,
      });

      // Send the updated committee data to the client
      res.json(updatedCommittee);
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /committees/:id
   */
  public async deleteCommittee(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'delete_committee', {
      committee_id: id,
    });

    try {
      // Check if the committee ID is provided
      if (!id) {
        // Create a validation error
        const validationError = ServiceValidationError.forField('id', 'Committee ID is required', {
          operation: 'delete_committee',
          service: 'committee_controller',
          path: req.path,
        });

        // Send the validation error to the next middleware
        next(validationError);
        return;
      }

      // Delete the committee
      await this.committeeService.deleteCommittee(req, id);

      // Log the success
      logger.success(req, 'delete_committee', startTime, {
        committee_id: id,
      });

      // Send the response to the client
      res.status(204).send();
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * GET /committees/:id/members
   */
  public async getCommitteeMembers(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'get_committee_members', {
      committee_id: id,
      query_params: logger.sanitize(req.query as Record<string, any>),
    });

    try {
      // Check if the committee ID is provided
      if (!id) {
        // Create a validation error
        const validationError = ServiceValidationError.forField('id', 'Committee ID is required', {
          operation: 'get_committee_members',
          service: 'committee_controller',
          path: req.path,
        });

        // Send the validation error to the next middleware
        next(validationError);
        return;
      }

      // Resolve a vanity slug to the canonical UID so the visibility, writer and auditor checks
      // below run against the real committee object
      const committeeUid = await this.committeeService.resolveCommitteeUid(req, id, {
        operation: 'get_committee_members',
        service: 'committee_controller',
        path: req.path,
      });

      // Enforce member_visibility: hidden (or unset) rosters are readable only by writers/auditors
      const committee = await this.committeeService.getCommitteeById(req, committeeUid, { includeAuditor: true });
      if (!canViewCommitteeRoster(committee)) {
        logger.success(req, 'get_committee_members', startTime, {
          committee_id: id,
          member_count: 0,
          roster_hidden: true,
        });
        res.json([]);
        return;
      }

      // Get the committee members
      const roster = await this.committeeService.getCommitteeMembers(req, committeeUid, req.query);
      // Label formation team members only for callers who may read the group's grants (`committee#auditor`, which
      // writers hold, as for `GET /committees/:uid/settings`). Team membership is not in those settings, so this shows
      // these callers something new.
      const canSeeGrants = !!committee.writer || committee.auditor === true;
      const members = canSeeGrants ? await markFormationTeamManagers(req, this.natsService, committeeUid, roster) : roster;

      // Log the success
      logger.success(req, 'get_committee_members', startTime, {
        committee_id: id,
        member_count: members.length,
      });

      // Send the members data to the client
      res.json(members);
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * GET /committees/:id/members/:memberId
   */
  public async getCommitteeMemberById(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, memberId } = req.params;
    const startTime = logger.startOperation(req, 'get_committee_member_by_id', {
      committee_id: id,
      member_id: memberId,
    });

    try {
      // Check if the committee ID is provided
      if (!id) {
        // Create a validation error
        const validationError = ServiceValidationError.forField('id', 'Committee ID is required', {
          operation: 'get_committee_member_by_id',
          service: 'committee_controller',
          path: req.path,
        });

        // Send the validation error to the next middleware
        next(validationError);
        return;
      }

      // memberId is interpolated into the upstream request path, so anything other than a UUID is
      // rejected before it reaches the proxy layer
      if (!memberId || !isUuid(memberId)) {
        // Create a validation error
        const validationError = ServiceValidationError.forField('memberId', 'Member ID must be a valid UUID', {
          operation: 'get_committee_member_by_id',
          service: 'committee_controller',
          path: req.path,
        });

        // Send the validation error to the next middleware
        next(validationError);
        return;
      }

      // Resolve a vanity slug to the canonical UID so the visibility, writer and auditor checks
      // below run against the real committee object
      const committeeUid = await this.committeeService.resolveCommitteeUid(req, id, {
        operation: 'get_committee_member_by_id',
        service: 'committee_controller',
        path: req.path,
      });

      // Enforce member_visibility: hidden (or unset) rosters are readable only by writers/auditors
      const committee = await this.committeeService.getCommitteeById(req, committeeUid, { includeAuditor: true });
      if (!canViewCommitteeRoster(committee)) {
        throw new AuthorizationError('You do not have permission to view members of this committee', {
          operation: 'get_committee_member_by_id',
          service: 'committee_controller',
          path: req.path,
        });
      }

      // Get the committee member by ID
      const member = await this.committeeService.getCommitteeMemberById(req, committeeUid, memberId);

      // Log the success
      logger.success(req, 'get_committee_member_by_id', startTime, {
        committee_id: id,
        member_id: memberId,
      });

      // Send the member data to the client
      res.json(member);
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * POST /committees/:id/members
   */
  public async createCommitteeMember(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const skipNotification = getStringQueryParam(req, 'skip_notification') === 'true';
    const startTime = logger.startOperation(req, 'create_committee_member', {
      committee_id: id,
      member_data: logger.sanitize(req.body),
      skip_notification: skipNotification,
    });

    try {
      // Check if the committee ID is provided
      if (!id) {
        // Create a validation error
        const validationError = ServiceValidationError.forField('id', 'Committee ID is required', {
          operation: 'create_committee_member',
          service: 'committee_controller',
          path: req.path,
        });

        // Send the validation error to the next middleware
        next(validationError);
        return;
      }

      // Get the member data
      const memberData: CreateCommitteeMemberRequest = req.body;

      // Create the committee member
      const newMember = await this.committeeService.createCommitteeMember(req, id, memberData, skipNotification);

      // Log the success
      logger.success(req, 'create_committee_member', startTime, {
        committee_id: id,
        member_id: newMember.uid,
      });

      // Send the new member data to the client
      res.status(201).json(newMember);
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * POST /committees/:id/members/bulk
   */
  public async bulkCreateCommitteeMembers(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const skipNotification = getStringQueryParam(req, 'skip_notification') === 'true';
    const members: unknown = req.body?.members;
    const rowCount = Array.isArray(members) ? members.length : 0;
    // Log counts only, never the body: the rows carry imported personal data.
    const startTime = logger.startOperation(req, 'bulk_create_committee_members', {
      committee_id: id,
      row_count: rowCount,
      skip_notification: skipNotification,
    });

    try {
      if (!id) {
        next(
          ServiceValidationError.forField('id', 'Committee ID is required', {
            operation: 'bulk_create_committee_members',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      if (!Array.isArray(members) || members.length === 0 || members.length > MEMBER_IMPORT_BULK_CHUNK_SIZE_MAX) {
        next(
          ServiceValidationError.forField('members', `members must be an array of 1 to ${MEMBER_IMPORT_BULK_CHUNK_SIZE_MAX} rows`, {
            operation: 'bulk_create_committee_members',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      const result = await this.committeeService.bulkCreateCommitteeMembers(req, id, members as CreateCommitteeMemberRequest[], skipNotification);

      logger.success(req, 'bulk_create_committee_members', startTime, {
        committee_id: id,
        row_count: rowCount,
        added: result.added,
        skipped: result.skipped,
        failed: result.failed,
      });

      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /committees/:id/members/account-lookup
   *
   * Finds the LF account that owns an exact primary or verified email for the Add Member dialog
   * (#7229). Only the group's writers may look accounts up, so the endpoint can't be used to check
   * whether an address has an LF account: `assertCommitteeWrite` runs before any directory call.
   * The email arrives in the body (never the URL) and is never logged.
   */
  public async lookupCommitteeMemberAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'lookup_committee_member_account', { committee_id: id });

    try {
      if (!id || !isUuid(id)) {
        next(
          ServiceValidationError.forField('id', 'Committee ID must be a valid UUID', {
            operation: 'lookup_committee_member_account',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      const email: unknown = req.body?.email;
      if (typeof email !== 'string' || !isEmailShape(email)) {
        next(
          ServiceValidationError.forField('email', 'A full email address is required', {
            operation: 'lookup_committee_member_account',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      await assertCommitteeWrite(req, id, 'lookup_committee_member_account');

      const result = await this.committeeService.lookupMemberAccountByEmail(req, email);

      logger.success(req, 'lookup_committee_member_account', startTime, { committee_id: id, found: result !== null });

      const response: CommitteeMemberAccountLookupResponse = { result };
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /committees/:id/members/name-lookup
   *
   * Names for a pasted email list (#7154). Only the group's writers may call it. The body is validated before
   * `assertCommitteeWrite`, which runs before any lookup. Each result carries the address, both names and the
   * source, nothing else; only counts are logged.
   */
  public async lookupCommitteeMemberNames(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'lookup_committee_member_names', { committee_id: id });
    const invalid = (field: string, message: string): ServiceValidationError =>
      ServiceValidationError.forField(field, message, { operation: 'lookup_committee_member_names', service: 'committee_controller', path: req.path });

    try {
      if (!id || !isUuid(id)) {
        next(invalid('id', 'Committee ID must be a valid UUID'));
        return;
      }

      const emails: unknown = req.body?.emails;
      if (
        !Array.isArray(emails) ||
        emails.length === 0 ||
        emails.length > MEMBER_NAME_LOOKUP_MAX_EMAILS ||
        !emails.every((email) => typeof email === 'string' && isEmailShape(email))
      ) {
        next(invalid('emails', `Provide 1 to ${MEMBER_NAME_LOOKUP_MAX_EMAILS} email addresses`));
        return;
      }

      await assertCommitteeWrite(req, id, 'lookup_committee_member_names');

      // The shape check trims before testing, so trim here too: a padded address would match no record.
      const results = await this.committeeMemberNameLookupService.lookupNames(
        req,
        emails.map((email: string) => email.trim())
      );

      logger.success(req, 'lookup_committee_member_names', startTime, { committee_id: id, requested: emails.length, found: results.length });

      const response: CommitteeMemberNameLookupResponse = { results };
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /committees/:id/invites/account-reconcile
   *
   * After a direct add, revokes this group's pending invites that belong to the same LF account as an added
   * member under another verified email (#7277). Only the group's writers may call it, and the body is
   * validated before `assertCommitteeWrite`. The response is counts only, never an email or username, and
   * the emails are never logged.
   */
  public async reconcileCommitteeInviteAccounts(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'reconcile_committee_invite_accounts', { committee_id: id });

    try {
      const fail = (field: string, message: string): void =>
        next(
          ServiceValidationError.forField(field, message, {
            operation: 'reconcile_committee_invite_accounts',
            service: 'committee_controller',
            path: req.path,
          })
        );

      if (!id || !isUuid(id)) {
        fail('id', 'Committee ID must be a valid UUID');
        return;
      }

      const memberEmails = this.parseReconcileList(req.body?.member_emails, isEmailShape);
      if (!memberEmails) {
        fail('member_emails', `member_emails must list 1 to ${COMMITTEE_INVITE_ACCOUNT_RECONCILE_MAX_ITEMS} full email addresses`);
        return;
      }

      const inviteUids = this.parseReconcileList(req.body?.invite_uids, isUuid);
      if (!inviteUids) {
        fail('invite_uids', `invite_uids must list 1 to ${COMMITTEE_INVITE_ACCOUNT_RECONCILE_MAX_ITEMS} invite UUIDs`);
        return;
      }

      await assertCommitteeWrite(req, id, 'reconcile_committee_invite_accounts');

      const { revoked, unresolved, failed } = await this.committeeService.reconcileAccountInvites(req, id, memberEmails, inviteUids);

      logger.success(req, 'reconcile_committee_invite_accounts', startTime, {
        committee_id: id,
        member_count: memberEmails.length,
        invite_count: inviteUids.length,
        revoked,
        unresolved,
        failed,
      });

      const response: CommitteeInviteAccountReconcileResponse = { revoked, unresolved, failed };
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /committees/:id/members/:memberId
   */
  public async updateCommitteeMember(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, memberId } = req.params;
    const startTime = logger.startOperation(req, 'update_committee_member', {
      committee_id: id,
      member_id: memberId,
      update_data: logger.sanitize(req.body),
    });

    try {
      // id and memberId are interpolated into the upstream request path, so anything other than a
      // UUID is rejected before it reaches the proxy layer
      if (!id || !isUuid(id)) {
        // Create a validation error
        const validationError = ServiceValidationError.forField('id', 'Committee ID must be a valid UUID', {
          operation: 'update_committee_member',
          service: 'committee_controller',
          path: req.path,
        });

        // Send the validation error to the next middleware
        next(validationError);
        return;
      }

      if (!memberId || !isUuid(memberId)) {
        // Create a validation error
        const validationError = ServiceValidationError.forField('memberId', 'Member ID must be a valid UUID', {
          operation: 'update_committee_member',
          service: 'committee_controller',
          path: req.path,
        });

        // Send the validation error to the next middleware
        next(validationError);
        return;
      }

      // Get the update data
      const updateData: Partial<CreateCommitteeMemberRequest> = req.body;

      // Update the committee member
      const updatedMember = await this.committeeService.updateCommitteeMember(req, id, memberId, updateData);

      // Log the success
      logger.success(req, 'update_committee_member', startTime, {
        committee_id: id,
        member_id: memberId,
      });

      // Send the updated member data to the client
      res.json(updatedMember);
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /committees/:id/members/:memberId
   */
  public async deleteCommitteeMember(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, memberId } = req.params;
    const startTime = logger.startOperation(req, 'delete_committee_member', {
      committee_id: id,
      member_id: memberId,
    });

    try {
      // id and memberId are interpolated into the upstream request path, so anything other than a
      // UUID is rejected before it reaches the proxy layer
      if (!id || !isUuid(id)) {
        // Create a validation error
        const validationError = ServiceValidationError.forField('id', 'Committee ID must be a valid UUID', {
          operation: 'delete_committee_member',
          service: 'committee_controller',
          path: req.path,
        });

        // Send the validation error to the next middleware
        next(validationError);
        return;
      }

      if (!memberId || !isUuid(memberId)) {
        // Create a validation error
        const validationError = ServiceValidationError.forField('memberId', 'Member ID must be a valid UUID', {
          operation: 'delete_committee_member',
          service: 'committee_controller',
          path: req.path,
        });

        // Send the validation error to the next middleware
        next(validationError);
        return;
      }

      // Delete the committee member
      await this.committeeService.deleteCommitteeMember(req, id, memberId);

      // Log the success
      logger.success(req, 'delete_committee_member', startTime, {
        committee_id: id,
        member_id: memberId,
      });

      // Send the response to the client
      res.status(204).send();
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  // ── Invite Endpoints ──────────────────────────────────────────────────────

  /**
   * GET /committees/:id/invites
   */
  public async getCommitteeInvites(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'get_committee_invites', { committee_id: id });

    try {
      if (!id) {
        next(
          ServiceValidationError.forField('id', 'Committee ID is required', {
            operation: 'get_committee_invites',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      const invites = await this.committeeService.getCommitteeInvites(req, id, req.query);

      logger.success(req, 'get_committee_invites', startTime, { committee_id: id, invite_count: invites.length });
      res.json(invites);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /committees/:id/invites
   */
  public async createCommitteeInvite(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'create_committee_invite', {
      committee_id: id,
      invite_data: logger.sanitize(req.body),
    });

    try {
      if (!id) {
        next(
          ServiceValidationError.forField('id', 'Committee ID is required', {
            operation: 'create_committee_invite',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      const inviteData: CreateCommitteeInviteRequest = req.body;
      const trimmedEmail = typeof inviteData?.invitee_email === 'string' ? inviteData.invitee_email.trim() : '';

      if (!trimmedEmail) {
        next(
          ServiceValidationError.forField('invitee_email', 'Invitee email is required', {
            operation: 'create_committee_invite',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      const invite = await this.committeeService.createCommitteeInvite(req, id, { ...inviteData, invitee_email: trimmedEmail });

      logger.success(req, 'create_committee_invite', startTime, { committee_id: id, invite_id: invite.uid });
      res.status(201).json(invite);
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /committees/:id/invites/:inviteId
   */
  public async revokeCommitteeInvite(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, inviteId } = req.params;
    const startTime = logger.startOperation(req, 'revoke_committee_invite', {
      committee_id: id,
      invite_id: inviteId,
    });

    try {
      if (!id) {
        next(
          ServiceValidationError.forField('id', 'Committee ID is required', {
            operation: 'revoke_committee_invite',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      if (!inviteId) {
        next(
          ServiceValidationError.forField('inviteId', 'Invite ID is required', {
            operation: 'revoke_committee_invite',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      await this.committeeService.revokeCommitteeInvite(req, id, inviteId);

      logger.success(req, 'revoke_committee_invite', startTime, { committee_id: id, invite_id: inviteId });
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/committees/:id/invites/:inviteId/accept
   */
  public async acceptCommitteeInvite(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, inviteId } = req.params;
    const startTime = logger.startOperation(req, 'accept_committee_invite', {
      committee_id: id,
      invite_id: inviteId,
    });

    try {
      if (!id) {
        next(
          ServiceValidationError.forField('id', 'Committee ID is required', {
            operation: 'accept_committee_invite',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      if (!inviteId) {
        next(
          ServiceValidationError.forField('inviteId', 'Invite ID is required', {
            operation: 'accept_committee_invite',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      // Validate UUID format (path params are decoded before routing) — consistent with the rest of
      // this controller and avoids forwarding a malformed UID pair upstream.
      if (!FOLDER_UID_PATTERN.test(id) || !FOLDER_UID_PATTERN.test(inviteId)) {
        next(
          ServiceValidationError.forField('inviteId', 'Committee ID and Invite ID must be valid UUIDs', {
            operation: 'accept_committee_invite',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      // Reject bodies that are not a plain object (e.g. null, arrays, primitives).
      // The client always sends at least {} — this guard catches malformed bodies only.
      if (req.body !== undefined && (req.body === null || typeof req.body !== 'object' || Array.isArray(req.body))) {
        next(
          ServiceValidationError.forField('body', 'Request body must be a JSON object', {
            operation: 'accept_committee_invite',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      // Build an explicit allowlist payload — never forward unknown client-supplied fields upstream.
      const acceptData: AcceptCommitteeInviteRequest = {};

      const body = (req.body ?? {}) as AcceptCommitteeInviteRequest;
      const orgName = typeof body.organization?.name === 'string' ? body.organization.name.trim() : '';
      const orgId = typeof body.organization?.id === 'string' ? body.organization.id.trim() : '';

      // Upstream accepts "organization id OR (organization name + domain)" — treat either as present.
      const hasOrg = !!(orgName || orgId);

      // Skip the FGA-gated pending-invite lookup when the accept originates from the LFID invite
      // flow — the invite UID was already known from the JWT, but the FGA invitee tuple may not
      // have propagated yet. The committee-service is authoritative for invite existence, invitee
      // identity, and org requirements regardless of this flag: an unauthorized accept (wrong
      // invitee, nonexistent invite, missing org) is still rejected upstream. The BFF pre-check
      // below is a defense-in-depth optimization for non-LFID paths, not the primary security
      // gate. Only the literal boolean true enables this path — truthy strings or objects fall
      // through to the standard check (LFXV2-2453).
      if (body.from_lfid_invite !== true) {
        // Determine org-required using the invite's own organization_required field — accessible
        // to the invitee via the email-scoped query index regardless of committee-viewer status.
        const userEmail = getEffectiveEmail(req);
        if (!userEmail) {
          next(
            ServiceValidationError.forField('email', 'User email not found in authentication context', {
              operation: 'accept_committee_invite',
              service: 'committee_controller',
              path: req.path,
            })
          );
          return;
        }

        const pendingInvite = await this.committeeService.getPendingInviteForUser(req, userEmail, id, inviteId);
        if (!pendingInvite) {
          next(
            ServiceValidationError.forField('inviteId', 'No matching pending invite found for this user', {
              operation: 'accept_committee_invite',
              service: 'committee_controller',
              path: req.path,
            })
          );
          return;
        }

        // BFF-side optimization only — committee-service independently enforces org requirements
        // and is the authoritative security boundary. Only enforce early when organization_required
        // is explicitly true; null/undefined (pre-v1.1 invites) defers to upstream.
        if (pendingInvite.organization_required === true && !hasOrg) {
          next(
            ServiceValidationError.forField('organization.name', 'Company is required for this group', {
              operation: 'accept_committee_invite',
              service: 'committee_controller',
              path: req.path,
            })
          );
          return;
        }
      }

      // Always forward the organization when the user supplied one — the upstream committee-service
      // is authoritative on org requirements and must receive the value regardless of whether the
      // invite's organization_required field is populated (it is absent on pre-v1.1 invites).
      if (hasOrg) {
        acceptData.organization = {
          name: orgName,
          id: orgId || null,
          website: typeof body.organization?.website === 'string' ? body.organization.website.trim() || null : null,
        };
      }

      // The LFID flow redirects to the committee page on success, so wait briefly for the
      // membership to be readable. Translated into a server-side option rather than forwarded as
      // a client claim; the strict `=== true` check matches the pre-check gate above. Safe as a
      // client-influenced latency decision — the worst a caller can do is lengthen or skip their
      // own bounded wait, and no authorization outcome depends on it.
      await this.committeeService.acceptCommitteeInvite(req, id, inviteId, acceptData, { confirmMembership: body.from_lfid_invite === true });

      logger.success(req, 'accept_committee_invite', startTime, { committee_id: id, invite_id: inviteId });
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/committees/:id/invites/:inviteId/decline
   */
  public async declineCommitteeInvite(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, inviteId } = req.params;
    const startTime = logger.startOperation(req, 'decline_committee_invite', {
      committee_id: id,
      invite_id: inviteId,
    });

    try {
      if (!id) {
        next(
          ServiceValidationError.forField('id', 'Committee ID is required', {
            operation: 'decline_committee_invite',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      if (!inviteId) {
        next(
          ServiceValidationError.forField('inviteId', 'Invite ID is required', {
            operation: 'decline_committee_invite',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      // Validate UUID format (path params are decoded before routing) — consistent with the rest of
      // this controller and avoids forwarding a malformed UID pair upstream.
      if (!FOLDER_UID_PATTERN.test(id) || !FOLDER_UID_PATTERN.test(inviteId)) {
        next(
          ServiceValidationError.forField('inviteId', 'Committee ID and Invite ID must be valid UUIDs', {
            operation: 'decline_committee_invite',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      await this.committeeService.declineCommitteeInvite(req, id, inviteId);

      logger.success(req, 'decline_committee_invite', startTime, { committee_id: id, invite_id: inviteId });
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  // ── Document Endpoints ──────────────────────────────────────────────────

  /**
   * GET /committees/:id/documents
   */
  public async getCommitteeDocuments(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'get_committee_documents', {
      committee_id: id,
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Committee ID is required', {
          operation: 'get_committee_documents',
          service: 'committee_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const documents = await this.committeeService.getCommitteeDocuments(req, id);

      logger.success(req, 'get_committee_documents', startTime, {
        committee_id: id,
        document_count: documents.length,
      });

      res.json(documents);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /committees/:id/documents
   */
  public async createCommitteeDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'create_committee_document', {
      committee_id: id,
      document_data: logger.sanitize(req.body),
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Committee ID is required', {
          operation: 'create_committee_document',
          service: 'committee_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const data: CreateCommitteeDocumentRequest = req.body;

      // Validate required fields
      const validDocTypes = ['link', 'folder'];
      const fieldErrors: Record<string, string> = {};
      if (!data.name?.trim()) {
        fieldErrors['name'] = 'Document name is required';
      }
      if (!data.type) {
        fieldErrors['type'] = 'Document type is required';
      } else if (!validDocTypes.includes(data.type)) {
        fieldErrors['type'] = `Document type must be one of: ${validDocTypes.join(', ')}`;
      }
      if (data.type === 'link' && !data.url?.trim()) {
        fieldErrors['url'] = 'URL is required for link documents';
      }

      if (Object.keys(fieldErrors).length > 0) {
        const validationError = ServiceValidationError.fromFieldErrors(fieldErrors, 'Validation failed', {
          operation: 'create_committee_document',
          service: 'committee_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const newDocument = await this.committeeService.createCommitteeDocument(req, id, data);

      logger.success(req, 'create_committee_document', startTime, {
        committee_id: id,
        document_uid: newDocument.uid,
      });

      res.status(201).json(newDocument);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /committees/:id/documents/upload
   *
   * Receives a raw binary file body, forwards as multipart/form-data to the
   * committee service. Metadata passed as query params: name, file_name,
   * content_type, file_size, description?
   */
  public async uploadCommitteeDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    // Prevents type confusion via repeated query-string keys (e.g. file_size[]=1).
    const name = getStringQueryParam(req, 'name');
    const fileName = getStringQueryParam(req, 'file_name');
    const contentType = getStringQueryParam(req, 'content_type');
    const fileSize = getStringQueryParam(req, 'file_size');
    const description = getStringQueryParam(req, 'description');
    const folderUid = getStringQueryParam(req, 'folder_uid');

    const startTime = logger.startOperation(req, 'upload_committee_document', {
      committee_id: id,
      file_name: fileName,
      file_size: fileSize,
      content_type: contentType,
      folder_uid: folderUid,
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Committee ID is required', {
          operation: 'upload_committee_document',
          service: 'committee_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Trim before validating so whitespace-only strings fail the required-field check.
      const trimmedName = name?.trim();
      const trimmedFileName = fileName?.trim();

      const fieldErrors: Record<string, string> = {};
      if (!trimmedName) fieldErrors['name'] = 'Document name is required';
      if (!trimmedFileName) fieldErrors['file_name'] = 'File name is required';
      if (!contentType) fieldErrors['content_type'] = 'Content type is required';
      if (!fileSize) fieldErrors['file_size'] = 'File size is required';

      if (Object.keys(fieldErrors).length > 0) {
        const validationError = ServiceValidationError.fromFieldErrors(fieldErrors, 'Upload request validation failed', {
          operation: 'upload_committee_document',
          service: 'committee_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const fileBuffer = req.body as Buffer;
      const fileSizeNum = parseInt(fileSize!, 10);

      if (isNaN(fileSizeNum) || fileSizeNum <= 0) {
        const validationError = ServiceValidationError.forField('file_size', 'File size must be a positive number', {
          operation: 'upload_committee_document',
          service: 'committee_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
        const validationError = ServiceValidationError.forField('body', 'Request body must contain file data', {
          operation: 'upload_committee_document',
          service: 'committee_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Reject if reported size doesn't match the actual body length.
      if (fileSizeNum !== fileBuffer.length) {
        const validationError = ServiceValidationError.forField(
          'file_size',
          `Reported file_size (${fileSizeNum}) does not match request body length (${fileBuffer.length})`,
          {
            operation: 'upload_committee_document',
            service: 'committee_controller',
            path: req.path,
          }
        );

        next(validationError);
        return;
      }

      // Server-side allowlist check — frontend allowlist can be bypassed by direct API calls.
      // Uses the same ALLOWED_FILE_TYPES + extension fallback as the file-upload component.
      if (!isFileTypeAllowed(contentType!, trimmedFileName!, ALLOWED_FILE_TYPES)) {
        next(
          ServiceValidationError.forField('content_type', `File type "${contentType}" is not allowed`, {
            operation: 'upload_committee_document',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      // Reject path-traversal patterns in the filename so upstream can't be tricked into
      // writing or referencing files outside the committee scope. Frontend strips these
      // already; the server enforces the same rule for direct callers. Control characters and
      // quotes are rejected too — they would break out of the multipart part's Content-Disposition
      // filename parameter.
      if (!isSafeUploadFileName(trimmedFileName!)) {
        next(
          ServiceValidationError.forField('file_name', 'File name contains invalid characters', {
            operation: 'upload_committee_document',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      // Validate folder_uid shape so upstream can't be sent a malformed identifier.
      const trimmedFolderUid = folderUid?.trim();
      if (trimmedFolderUid && !FOLDER_UID_PATTERN.test(trimmedFolderUid)) {
        next(
          ServiceValidationError.forField('folder_uid', 'folder_uid must be a valid UUID', {
            operation: 'upload_committee_document',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      const uploadData: UploadCommitteeDocumentRequest = {
        name: trimmedName!,
        file_name: trimmedFileName!,
        content_type: contentType!,
        file_size: fileSizeNum,
        ...(description && { description }),
        ...(trimmedFolderUid && { folder_uid: trimmedFolderUid }),
      };

      const result = await this.committeeService.uploadCommitteeDocument(req, id, fileBuffer, uploadData);

      logger.success(req, 'upload_committee_document', startTime, {
        committee_id: id,
        document_uid: result.uid,
        file_name: trimmedFileName,
        file_size: fileSizeNum,
      });

      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /committees/:id/documents/:documentId/download
   *
   * Streams the file binary from the upstream committee service straight to the
   * browser with `Content-Disposition: attachment` (RFC 5987 encoded) so the
   * browser triggers a download without the BFF buffering the whole payload in
   * memory — important under concurrent downloads given the 100MB upload limit.
   */
  public async downloadCommitteeDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, documentId } = req.params;
    const startTime = logger.startOperation(req, 'download_committee_document', {
      committee_id: id,
      document_id: documentId,
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Committee ID is required', {
          operation: 'download_committee_document',
          service: 'committee_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      if (!documentId) {
        const validationError = ServiceValidationError.forField('documentId', 'Document ID is required', {
          operation: 'download_committee_document',
          service: 'committee_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Fetch metadata and open the upstream stream in parallel.
      const [{ contentType, fileName }, upstream] = await Promise.all([
        this.committeeService.getCommitteeDocumentMetadata(req, id, documentId),
        this.committeeService.getCommitteeDocumentStream(req, id, documentId),
      ]);

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', contentDispositionAttachment(fileName));
      const upstreamLength = upstream.headers.get('content-length');
      if (upstreamLength) {
        res.setHeader('Content-Length', upstreamLength);
      }

      // pipeline() propagates stream errors to the catch block instead of hanging.
      await pipeline(Readable.fromWeb(upstream.body as NodeReadableStream<Uint8Array>), res);

      logger.success(req, 'download_committee_document', startTime, {
        committee_id: id,
        document_uid: documentId,
        file_name: fileName,
      });
    } catch (error) {
      // Headers already committed — can only end the stream.
      if (res.headersSent) {
        logger.error(req, 'download_committee_document', startTime, error, {
          committee_id: id,
          document_uid: documentId,
          stage: 'streaming',
        });
        if (!res.writableEnded) {
          res.end();
        }
        return;
      }
      next(error);
    }
  }

  /**
   * DELETE /committees/:id/documents/:documentId?type=link|file
   */
  public async deleteCommitteeDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, documentId } = req.params;
    const documentType = req.query['type'] as string;
    const validDeleteTypes: readonly string[] = DOCUMENT_DELETE_TYPES;
    const startTime = logger.startOperation(req, 'delete_committee_document', {
      committee_id: id,
      document_id: documentId,
      document_type: documentType,
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Committee ID is required', {
          operation: 'delete_committee_document',
          service: 'committee_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      if (!documentId) {
        const validationError = ServiceValidationError.forField('documentId', 'Document ID is required', {
          operation: 'delete_committee_document',
          service: 'committee_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      if (!documentType || !validDeleteTypes.includes(documentType)) {
        const message = !documentType ? 'Document type query parameter is required' : `Document type must be one of: ${validDeleteTypes.join(', ')}`;
        const validationError = ServiceValidationError.forField('type', message, {
          operation: 'delete_committee_document',
          service: 'committee_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      await this.committeeService.deleteCommitteeDocument(req, id, documentId, documentType as ProjectDocumentType);

      logger.success(req, 'delete_committee_document', startTime, {
        committee_id: id,
        document_id: documentId,
        document_type: documentType,
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * PATCH /committees/:id/documents/:documentId?type=folder|link|file
   * Body: `{ name?, parent_uid? }`. Renames and/or moves the record; `parent_uid: null` moves it to the root.
   */
  public async updateCommitteeDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, documentId } = req.params;
    const documentType = getStringQueryParam(req, 'type');
    const validUpdateTypes: readonly string[] = DOCUMENT_UPDATE_TYPES;
    const startTime = logger.startOperation(req, 'update_committee_document', {
      committee_id: id,
      document_id: documentId,
      document_type: documentType,
    });

    try {
      // id/documentId are interpolated directly into the upstream request path — reject anything that isn't a UUID before it
      // reaches the proxy layer, or a crafted id can traverse/retarget the upstream call.
      if (!id || !isUuid(id)) {
        next(
          ServiceValidationError.forField('id', 'Committee ID must be a valid UUID', {
            operation: 'update_committee_document',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      if (!documentId || !isUuid(documentId)) {
        next(
          ServiceValidationError.forField('documentId', 'Document ID must be a valid UUID', {
            operation: 'update_committee_document',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      if (!documentType || !validUpdateTypes.includes(documentType)) {
        const message = !documentType ? 'Document type query parameter is required' : `Document type must be one of: ${validUpdateTypes.join(', ')}`;
        next(
          ServiceValidationError.forField('type', message, {
            operation: 'update_committee_document',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      const type = documentType as ProjectDocumentType;
      const { request, fieldErrors } = parseDocumentUpdateRequest(req.body, type, COMMITTEE_DOCUMENT_NAME_MAX_LENGTH[type]);
      if (Object.keys(fieldErrors).length > 0) {
        next(
          ServiceValidationError.fromFieldErrors(fieldErrors, 'Validation failed', {
            operation: 'update_committee_document',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      const updated = await this.committeeService.updateCommitteeDocument(req, id, documentId, type, request);

      logger.success(req, 'update_committee_document', startTime, {
        committee_id: id,
        document_id: documentId,
        document_type: documentType,
      });

      res.status(200).json(updated);
    } catch (error) {
      next(error);
    }
  }

  // ── Sub-groups Endpoint ─────────────────────────────────────────────────

  /**
   * GET /committees/:id/children
   * Returns child committees (sub-groups) of a parent committee.
   */
  public async getCommitteeChildren(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'get_committee_children', { parent_id: id });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Committee ID is required', {
          operation: 'get_committee_children',
          service: 'committee_controller',
          path: req.path,
        });
        next(validationError);
        return;
      }

      // Use the query service's dedicated `parent` parameter for structured parent-child lookups.
      // Format: `committee:{uid}` — matches the `^[a-zA-Z]+:[a-zA-Z0-9_-]+$` pattern in the query service.
      const children = await this.committeeService.getCommittees(req, { ...req.query, parent: `committee:${id}` });

      if (children.length === 0) {
        logger.warning(req, 'get_committee_children', 'No child committees found', { parent_id: id });
      }

      logger.success(req, 'get_committee_children', startTime, {
        parent_id: id,
        children_count: children.length,
      });

      res.json(children);
    } catch (error) {
      next(error);
    }
  }

  // ── Join / Leave Endpoints ───────────────────────────────────────────────

  /**
   * POST /committees/:id/join
   * Self-join an open committee.
   */
  public async joinCommittee(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const { organization } = req.body as { organization?: CommitteeOrganizationReference };
    const startTime = logger.startOperation(req, 'join_committee', { committee_id: id });

    try {
      const member = await this.committeeService.joinCommittee(req, id, organization);

      logger.success(req, 'join_committee', startTime, { committee_id: id });
      res.status(201).json(member);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /committees/my-applications
   * Returns all of the caller's own pending join applications across every committee.
   * No writer guard — callers can only see their own applications.
   */
  public async getMyApplications(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_my_committee_applications', {});

    try {
      res.set('Cache-Control', 'private, no-cache');
      const applications = await this.committeeService.getMyApplications(req);
      logger.success(req, 'get_my_committee_applications', startTime, { count: applications.length });
      res.json(applications);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /committees/:id/my-applications
   * Returns the caller's own pending join application, or 404 when none exists.
   * No writer guard — callers can only see their own application.
   */
  public async getMyApplication(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'get_my_committee_application', { committee_id: id });

    try {
      res.set('Cache-Control', 'private, no-cache');
      const application = await this.committeeService.getMyApplication(req, id);

      if (!application) {
        return next(
          new ResourceNotFoundError('Committee application', id, {
            operation: 'get_my_committee_application',
            service: 'committee_controller',
            path: `/committees/${id}/my-applications`,
          })
        );
      }

      logger.success(req, 'get_my_committee_application', startTime, { committee_id: id, found: true, application_uid: application.uid });
      res.json(application);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /committees/:id/applications
   * Submit a join application for a committee with join_mode 'application'.
   */
  public async submitApplication(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'submit_committee_application', { committee_id: id });

    try {
      const body = req.body as CreateCommitteeJoinApplicationRequest;
      const application = await this.committeeService.submitApplication(req, id, body);

      logger.success(req, 'submit_committee_application', startTime, { committee_id: id });
      res.status(201).json(application);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /committees/:id/applications
   * Lists join applications for a committee from the query index.
   */
  public async getCommitteeApplications(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'get_committee_applications', { committee_id: id });

    try {
      if (!id) {
        next(
          ServiceValidationError.forField('id', 'Committee ID is required', {
            operation: 'get_committee_applications',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      const applications = await this.committeeService.getCommitteeApplications(req, id, req.query);

      logger.success(req, 'get_committee_applications', startTime, {
        committee_id: id,
        application_count: applications.length,
      });
      res.json(applications);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /committees/:id/applications/:applicationId/approve
   */
  public async approveApplication(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, applicationId } = req.params;
    const startTime = logger.startOperation(req, 'approve_committee_application', {
      committee_id: id,
      application_id: applicationId,
    });

    try {
      if (!id || !applicationId) {
        next(
          ServiceValidationError.forField('id', 'Committee ID and application ID are required', {
            operation: 'approve_committee_application',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      const body = (req.body ?? {}) as ApproveCommitteeJoinApplicationRequest;
      const member = await this.committeeService.approveApplication(req, id, applicationId, body);

      logger.success(req, 'approve_committee_application', startTime, {
        committee_id: id,
        application_id: applicationId,
        member_id: member.uid,
      });
      res.status(201).json(member);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /committees/:id/applications/:applicationId/reject
   */
  public async rejectApplication(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, applicationId } = req.params;
    const startTime = logger.startOperation(req, 'reject_committee_application', {
      committee_id: id,
      application_id: applicationId,
    });

    try {
      if (!id || !applicationId) {
        next(
          ServiceValidationError.forField('id', 'Committee ID and application ID are required', {
            operation: 'reject_committee_application',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      const body = (req.body ?? {}) as RejectCommitteeJoinApplicationRequest;
      const application = await this.committeeService.rejectApplication(req, id, applicationId, body);

      logger.success(req, 'reject_committee_application', startTime, {
        committee_id: id,
        application_id: applicationId,
      });
      res.json(application);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /committees/:id/applications/:applicationId/withdraw
   * Withdraws the caller's own pending application; upstream answers 403 for anyone but the applicant.
   */
  public async withdrawApplication(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, applicationId } = req.params;
    const startTime = logger.startOperation(req, 'withdraw_committee_application', {
      committee_id: id,
      application_id: applicationId,
    });

    try {
      // Both go into the upstream path, which only takes UUIDs.
      if (!isUuid(id ?? '') || !isUuid(applicationId ?? '')) {
        next(
          ServiceValidationError.forField('id', 'Committee ID and application ID must be UUIDs', {
            operation: 'withdraw_committee_application',
            service: 'committee_controller',
            path: req.path,
          })
        );
        return;
      }

      const application = await this.committeeService.withdrawApplication(req, id, applicationId);

      logger.success(req, 'withdraw_committee_application', startTime, {
        committee_id: id,
        application_id: applicationId,
      });
      res.json(application);
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /committees/:id/leave
   */
  public async leaveCommittee(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'leave_committee', { committee_id: id });

    try {
      await this.committeeService.leaveCommittee(req, id);

      logger.success(req, 'leave_committee', startTime, { committee_id: id });
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  // ── Calendar ICS Endpoint ────────────────────────────────────────────────

  /**
   * GET /committees/:id/calendar.ics
   * Returns an iCalendar (.ics) file containing all meetings for the committee.
   * MeetingService is injected here rather than CommitteeService to avoid a
   * circular dependency (MeetingService already imports CommitteeService).
   */
  public async getCommitteeCalendar(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'get_committee_calendar', { committee_id: id });

    // Validate UID before using in query tags and Content-Disposition header
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) {
      next(ServiceValidationError.forField('id', 'Invalid committee ID', { operation: 'get_committee_calendar' }));
      return;
    }

    try {
      // This endpoint is mounted only under /public/api, so there is no OIDC session and no caller-
      // supplied bearer token to reuse — hence M2M. The guard stays defensive in case it is ever
      // additionally mounted behind auth.
      if (!req.bearerToken) {
        req.bearerToken = await generateM2MToken(req);
      }

      const query = { tags: `committee_uid:${id}` };

      // Paginate both upcoming and past meetings — first page only would silently
      // drop meetings once a committee exceeds the default page size.
      const [upcoming, past, calname] = await Promise.all([
        fetchAllMeetingPages((token) => this.meetingService.getMeetings(req, token ? { ...query, page_token: token } : query, 'v1_meeting', false)),
        fetchAllMeetingPages((token) => this.meetingService.getMeetings(req, token ? { ...query, page_token: token } : query, 'v1_past_meeting', false)),
        this.committeeService
          .getCommitteeById(req, id)
          // Anonymous endpoint, and a committee UID is obtainable anonymously from the public meetings
          // feed — including for committees the public group directory withholds. Publishing the name in
          // X-WR-CALNAME would hand back exactly the label that directory refuses to list, so gate it on
          // the same `public` flag `getPublicGroupById` enforces. The committee's PUBLIC meetings stay
          // listed either way; they are already discoverable through the project's public feed.
          .then((committee) => (committee.public ? committee.name : undefined))
          .catch((error) => {
            logger.warning(req, 'get_committee_calendar', 'Failed to resolve committee name for X-WR-CALNAME', { committee_id: id, err: error });
            return undefined;
          }),
      ]);

      // Filter PRIVATE meetings from the public feed. Restricted (invited-guests-only) public meetings are
      // still listed so their existence is discoverable; join authorization is enforced separately at join time.
      const allMeetings = [...upcoming, ...past].filter((m) => m.visibility === MeetingVisibility.PUBLIC);
      const events = meetingsToVEvents(allMeetings);
      const ics = buildVCalendar(events, '-//LFX//Committee Calendar//EN', calname);

      logger.success(req, 'get_committee_calendar', startTime, {
        committee_id: id,
        event_count: events.length,
        filtered_out: upcoming.length + past.length - allMeetings.length,
      });

      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="committee-${id}.ics"`);
      res.setHeader('Cache-Control', 'public, max-age=900'); // 15 minutes — reduces load from calendar clients polling every 15-60 minutes
      res.send(ics);
    } catch (error) {
      next(error);
    }
  }

  /**
   * A reconcile body list (#7277): an array of 1 to `COMMITTEE_INVITE_ACCOUNT_RECONCILE_MAX_ITEMS` strings that
   * each pass `isValid`, or `null` for anything else.
   */
  private parseReconcileList(value: unknown, isValid: (entry: string) => boolean): string[] | null {
    if (!Array.isArray(value) || value.length === 0 || value.length > COMMITTEE_INVITE_ACCOUNT_RECONCILE_MAX_ITEMS) {
      return null;
    }
    return value.every((entry) => typeof entry === 'string' && isValid(entry)) ? (value as string[]) : null;
  }
}
