// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  ALLOWED_FILE_TYPES,
  DOCUMENT_DELETE_TYPES,
  DOCUMENT_UPDATE_TYPES,
  EDITABLE_STAFF_ROLES,
  EMAIL_REGEX,
  HTTP_HEADERS,
  LENS_REDIRECT_RESOURCES,
  PROJECT_DOCUMENT_NAME_MAX_LENGTH,
} from '@lfx-one/shared/constants';
import { MeetingVisibility } from '@lfx-one/shared/enums';
import {
  AddUserToProjectRequest,
  CreateProjectDocumentRequest,
  Meeting,
  PastMeeting,
  ProjectDocumentType,
  PublicCalendarMeeting,
  PublicProjectMeetingsResponse,
  PublicProjectSummary,
  RemoveUserFromProjectRequest,
  UpdateProjectStaffRequest,
  UpdateUserRoleRequest,
  UploadProjectDocumentRequest,
} from '@lfx-one/shared/interfaces';
import { computeIsFoundation, isFileTypeAllowed, isSafeUploadFileName, isUuid, maskIdentifierForLogs } from '@lfx-one/shared/utils';
import { NextFunction, Request, Response } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ReadableStream as NodeReadableStream } from 'node:stream/web';

import { ResourceNotFoundError, ServiceValidationError } from '../errors';
import { contentDispositionAttachment } from '../helpers/content-disposition.helper';
import { parseDocumentUpdateRequest } from '../helpers/document-update.helper';
import { buildVCalendar, fetchAllMeetingPages, meetingsToVEvents } from '../helpers/ics.helper';
import { validateProjectPermissionRole } from '../helpers/project-permission.helper';
import { getStringQueryParam, getValidatedDuplicateIdentifiers, validateUidParameter } from '../helpers/validation.helper';
import { CommitteeService } from '../services/committee.service';
import { logger } from '../services/logger.service';
import { MeetingService } from '../services/meeting.service';
import { ProjectService } from '../services/project.service';
import { getEffectiveEmail } from '../utils/auth-helper';
import { generateM2MToken } from '../utils/m2m-token.util';

const FOLDER_UID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Controller for handling project HTTP requests
 */
export class ProjectController {
  private projectService: ProjectService = new ProjectService();
  // Injected here (not on ProjectService) to avoid circular dependency — mirrors CommitteeController.
  private meetingService: MeetingService = new MeetingService();
  private committeeService: CommitteeService = new CommitteeService();

  /**
   * GET /projects
   */
  public async getProjects(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_projects', {
      query_params: logger.sanitize(req.query as Record<string, any>),
    });

    try {
      const projects = await this.projectService.getProjects(req, req.query as Record<string, any>);

      logger.success(req, 'get_projects', startTime, {
        project_count: projects.length,
      });

      res.json(projects);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /projects/slugs
   */
  public async getProjectSlugs(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_project_slugs');

    try {
      const slugs = await this.projectService.getProjectSlugs(req);

      logger.success(req, 'get_project_slugs', startTime, {
        slug_count: slugs.length,
      });

      res.json(slugs);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /projects/writer-summary — the complete, server-cached writer summary (#6419).
   */
  public async getWriterSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_writer_summary');

    try {
      const summary = await this.projectService.getCompleteWriterSummary(req);

      logger.success(req, 'get_writer_summary', startTime, {
        has_writer_foundation: summary.hasWriterFoundation,
        has_writer_project: summary.hasWriterProject,
        incomplete: summary.incomplete === true,
      });

      res.json(summary);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /projects/search
   */
  public async searchProjects(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { q } = req.query;
    const startTime = logger.startOperation(req, 'search_projects', {
      has_query: !!q,
    });

    try {
      // Check if the search query is provided and is a string
      if (!q || typeof q !== 'string') {
        // Create a validation error
        const validationError = ServiceValidationError.forField('q', 'Search query is required and must be a string', {
          operation: 'search_projects',
          service: 'project_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const results = await this.projectService.searchProjects(req, q);

      logger.success(req, 'search_projects', startTime, {
        result_count: results.length,
      });

      // Send the results to the client
      res.json(results);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /projects/:slug
   */
  public async getProjectBySlug(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { slug } = req.params;
    const startTime = logger.startOperation(req, 'get_project_by_slug', {
      slug,
    });

    try {
      // Check if the project slug is provided
      if (!slug) {
        // Create a validation error
        const validationError = ServiceValidationError.forField('slug', 'Project slug is required', {
          operation: 'get_project_by_slug',
          service: 'project_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const includeMeetingCoordinator = req.query['meeting_coordinator'] === 'true';
      const includeAuditor = req.query['auditor'] === 'true';
      const strictWriter = req.query['strict_writer'] === 'true';

      // A uuid slug fetches by id; otherwise resolve by slug
      const project = isUuid(slug)
        ? await this.projectService.getProjectById(req, slug, true, includeMeetingCoordinator, includeAuditor, strictWriter)
        : await this.projectService.getProjectBySlug(req, slug, includeMeetingCoordinator, includeAuditor, strictWriter);

      logger.success(req, 'get_project_by_slug', startTime, {
        slug,
        project_uid: project.uid,
      });

      // Send the project to the client
      res.json(project);
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * GET /projects/:uid/sfid — UUID → Salesforce 18-char ID translation via NATS.
   * Returns `{ sfid: string | null }`; null on lookup failure so callers can hide cleanly.
   * Project access is enforced via getProjectById before the NATS mapping (FGA on upstream).
   */
  public async getProjectSfid(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'get_project_sfid', { project_uid: uid });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'get_project_sfid',
          service: 'project_controller',
        })
      ) {
        return;
      }

      await this.projectService.getProjectById(req, uid, false);
      const sfid = await this.projectService.getProjectSfidByUid(req, uid);

      logger.success(req, 'get_project_sfid', startTime, {
        project_uid: uid,
        resolved: sfid != null,
      });

      res.json({ sfid });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /projects/:uid/permissions
   */
  public async getProjectPermissions(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'get_project_permissions', {
      uid,
    });

    try {
      // uid is interpolated directly into the upstream request path — reject anything that
      // isn't a UUID before it reaches the proxy layer (linuxfoundation/lfx-self-serve-ops#434).
      if (!uid || !isUuid(uid)) {
        const validationError = ServiceValidationError.forField('uid', 'Project uid must be a valid UUID', {
          operation: 'get_project_permissions',
          service: 'project_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Get the project permissions
      const settings = await this.projectService.getProjectSettings(req, uid);

      // Log the success
      logger.success(req, 'get_project_permissions', startTime, {
        uid,
        project_uid: settings.uid,
      });

      // Send the permissions to the client
      res.json(settings);
    } catch (error) {
      // Send the error to the next middleware
      next(error);
    }
  }

  /**
   * POST /projects/:uid/permissions - Add user
   */
  public async addUserToProjectPermissions(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'add_user_project_permissions', {
      uid,
    });

    try {
      // Validate project uid
      if (!uid) {
        const validationError = ServiceValidationError.forField('uid', 'Project uid is required', {
          operation: 'add_user_project_permissions',
          service: 'project_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const userData: AddUserToProjectRequest = req.body;

      // For the manual-add flow the frontend may omit username (users without a known
      // username are valid). Fall back to the email field as the routing identifier.
      const identifier = (userData.username || userData.email || '').trim();

      // Validate required fields — role is always required; at least one of username/email must be present
      if (!identifier || !userData.role) {
        const validationError = ServiceValidationError.forField('body', 'Username (or email) and role are required', {
          operation: 'add_user_project_permissions',
          service: 'project_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Validate role value
      const addRoleError = validateProjectPermissionRole(userData.role, 'add_user_project_permissions', req.path);
      if (addRoleError) {
        next(addRoleError);
        return;
      }

      // Check if manual user data is provided (for users not found in directory).
      // name is always present for manual adds and never present for directory email lookups,
      // so it's the correct discriminator — using email alone would misclassify a plain
      // { email, role } directory-lookup request as a manual add.
      let manualUserInfo: { name: string; email: string; username?: string; avatar?: string } | undefined;
      if (userData.name) {
        manualUserInfo = {
          name: userData.name,
          email: userData.email || '',
          // username is optional for manually-added users — preserve whatever was provided
          username: userData.username || undefined,
        };
        if (userData.avatar) {
          manualUserInfo.avatar = userData.avatar;
        }
      }

      // Pass the identifier (username or email fallback) to updateProjectPermissions
      const result = await this.projectService.updateProjectPermissions(req, uid, 'add', identifier, userData.role, manualUserInfo);

      logger.success(req, 'add_user_project_permissions', startTime, {
        uid,
        // Always the invitee's address on the manual-add path — masked like every sibling log in this chain.
        identifier: maskIdentifierForLogs(identifier),
        role: userData.role,
        is_manual: !!manualUserInfo,
      });

      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /projects/:uid/permissions/:username - Update user role
   */
  public async updateUserPermissionRole(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, username } = req.params;
    const startTime = logger.startOperation(req, 'update_user_role_project_permissions', {
      uid,
      username: maskIdentifierForLogs(username),
    });

    try {
      // Validate parameters
      if (!uid) {
        const validationError = ServiceValidationError.forField('uid', 'Project uid is required', {
          operation: 'update_user_role_project_permissions',
          service: 'project_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      if (!username) {
        const validationError = ServiceValidationError.forField('username', 'Username is required', {
          operation: 'update_user_role_project_permissions',
          service: 'project_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const roleData: UpdateUserRoleRequest = req.body;

      // Validate required fields
      if (!roleData.role) {
        const validationError = ServiceValidationError.forField('role', 'Role is required', {
          operation: 'update_user_role_project_permissions',
          service: 'project_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Validate role value
      const updateRoleError = validateProjectPermissionRole(roleData.role, 'update_user_role_project_permissions', req.path);
      if (updateRoleError) {
        next(updateRoleError);
        return;
      }

      const duplicateIdentifiers = getValidatedDuplicateIdentifiers(roleData.duplicateIdentifiers, 'update_user_role_project_permissions');

      const result = await this.projectService.updateProjectPermissions(req, uid, 'update', username, roleData.role, undefined, duplicateIdentifiers);

      logger.success(req, 'update_user_role_project_permissions', startTime, {
        uid,
        username: maskIdentifierForLogs(username),
        new_role: roleData.role,
      });

      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /projects/:uid/staff - Set or clear an editable project staff role
   * (Executive Director / Program Manager). `assignee: null` clears the role;
   * an assignee with only `email` triggers a server-side directory lookup, and
   * an assignee with `name` is a confirmed manual entry (lookup skipped).
   * Authorization is enforced upstream via OpenFGA on the forwarded user token.
   */
  public async updateProjectStaff(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'update_project_staff', { uid });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'update_project_staff',
          service: 'project_controller',
        })
      ) {
        return;
      }

      const staffData: UpdateProjectStaffRequest = req.body ?? {};

      // Validate role against the editable staff role allowlist
      if (!staffData.role || !EDITABLE_STAFF_ROLES.includes(staffData.role)) {
        const validationError = ServiceValidationError.forField('role', `Role must be one of: ${EDITABLE_STAFF_ROLES.join(', ')}`, {
          operation: 'update_project_staff',
          service: 'project_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Validate assignee: null clears the role; otherwise an object with a well-formed email
      // and, when present, a string name (a non-string name would throw on `.trim()` in the service).
      //
      // The email format is checked here, not only in the Angular form: on the manual-entry path
      // the service writes `assignee.email` straight into the persisted settings, so a caller
      // hitting this endpoint directly could otherwise store an arbitrary string as a project's
      // Executive Director / Program Manager email.
      if (
        staffData.assignee !== null &&
        (typeof staffData.assignee !== 'object' ||
          typeof staffData.assignee.email !== 'string' ||
          !EMAIL_REGEX.test(staffData.assignee.email.trim()) ||
          (typeof staffData.assignee.name !== 'undefined' && typeof staffData.assignee.name !== 'string'))
      ) {
        const validationError = ServiceValidationError.forField(
          'assignee',
          'Assignee must be null or an object with a valid email address and an optional string name',
          {
            operation: 'update_project_staff',
            service: 'project_controller',
            path: req.path,
          }
        );

        next(validationError);
        return;
      }

      const result = await this.projectService.updateProjectStaff(req, uid, staffData.role, staffData.assignee);

      logger.success(req, 'update_project_staff', startTime, {
        uid,
        role: staffData.role,
        cleared: staffData.assignee === null,
      });

      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /projects/:uid/formation-record - Change a project's stage and legal-entity fields from the
   * formation card (#5134). Only the keys present in the body change; the service guards on
   * `writer_guard` + formation-team membership before any upstream read.
   */
  public async updateFormationRecord(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    // Never log the body: it carries legal-entity data. Key names only, inside the service.
    const startTime = logger.startOperation(req, 'update_formation_record_request', { uid });

    try {
      if (
        !validateUidParameter(uid, req, next, {
          operation: 'update_formation_record',
          service: 'project_controller',
        })
      ) {
        return;
      }

      const result = await this.projectService.updateFormationRecord(req, uid, req.body);

      logger.success(req, 'update_formation_record_request', startTime, { uid });

      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /projects/:uid/formation-definition - Read a project's licensing and governance fields. The `ETag` header
   * carries the version to send back as `If-Match` on the write.
   */
  public async getFormationDefinition(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'get_formation_definition_request', { uid });

    try {
      if (!validateUidParameter(uid, req, next, { operation: 'get_formation_definition', service: 'project_controller' })) {
        return;
      }

      const { definition, etag } = await this.projectService.getFormationDefinition(req, uid);

      logger.success(req, 'get_formation_definition_request', startTime, { uid });

      // The ETag is the upstream revision, not a hash of this response, so it must not take part in HTTP caching.
      res.set('Cache-Control', 'no-store');
      res.set(HTTP_HEADERS.ETAG, etag);
      res.json(definition);
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /projects/:uid/formation-definition - Replace a project's licensing and governance fields. Requires the
   * `If-Match` header with the ETag from the read.
   */
  public async updateFormationDefinition(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'update_formation_definition_request', { uid });

    try {
      if (!validateUidParameter(uid, req, next, { operation: 'update_formation_definition', service: 'project_controller' })) {
        return;
      }

      const etag = req.get(HTTP_HEADERS.IF_MATCH)?.trim();
      if (!etag) {
        next(
          ServiceValidationError.forField(HTTP_HEADERS.IF_MATCH, 'The If-Match header is required', {
            operation: 'update_formation_definition',
            service: 'project_controller',
          })
        );
        return;
      }

      const result = await this.projectService.updateFormationDefinition(req, uid, etag, req.body);

      logger.success(req, 'update_formation_definition_request', startTime, { uid });

      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /projects/:uid/permissions/:username - Remove user
   */
  public async removeUserFromProjectPermissions(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, username } = req.params;
    const startTime = logger.startOperation(req, 'remove_user_project_permissions', {
      uid,
      username: maskIdentifierForLogs(username),
    });

    try {
      // Validate parameters
      if (!uid) {
        const validationError = ServiceValidationError.forField('uid', 'Project uid is required', {
          operation: 'remove_user_project_permissions',
          service: 'project_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      if (!username) {
        const validationError = ServiceValidationError.forField('username', 'Username is required', {
          operation: 'remove_user_project_permissions',
          service: 'project_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const removeData: RemoveUserFromProjectRequest = req.body ?? {};
      const duplicateIdentifiers = getValidatedDuplicateIdentifiers(removeData.duplicateIdentifiers, 'remove_user_project_permissions');
      await this.projectService.updateProjectPermissions(req, uid, 'remove', username, undefined, undefined, duplicateIdentifiers);

      logger.success(req, 'remove_user_project_permissions', startTime, {
        uid,
        username: maskIdentifierForLogs(username),
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /projects/pending-action-surveys - Get pending survey actions for the authenticated user
   */
  public async getPendingActionSurveys(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_pending_action_surveys');

    try {
      // Extract user email from auth context (impersonation-aware)
      const userEmail = getEffectiveEmail(req);
      if (!userEmail) {
        const validationError = ServiceValidationError.forField('email', 'User email not found in authentication context', {
          operation: 'get_pending_action_surveys',
          service: 'project_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Extract projectSlug from query parameters
      const projectSlug = req.query['projectSlug'] as string | undefined;
      if (!projectSlug) {
        const validationError = ServiceValidationError.forField('projectSlug', 'projectSlug query parameter is required', {
          operation: 'get_pending_action_surveys',
          service: 'project_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Get pending surveys from service
      const pendingActions = await this.projectService.getPendingActionSurveys(userEmail, projectSlug);

      logger.success(req, 'get_pending_action_surveys', startTime, {
        project_slug: projectSlug,
        survey_count: pendingActions.length,
      });

      res.json(pendingActions);
    } catch (error) {
      next(error);
    }
  }

  // ── Document Endpoints ──────────────────────────────────────────────────

  /**
   * GET /projects/:uid/documents
   */
  public async getProjectDocuments(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'get_project_documents', {
      project_id: uid,
    });

    try {
      if (!uid) {
        next(
          ServiceValidationError.forField('uid', 'Project ID is required', {
            operation: 'get_project_documents',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      const documents = await this.projectService.getProjectDocuments(req, uid);

      logger.success(req, 'get_project_documents', startTime, {
        project_id: uid,
        document_count: documents.length,
      });

      res.json(documents);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /projects/:uid/documents
   * JSON body — folder or link only. File uploads use the /upload endpoint.
   */
  public async createProjectDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    const startTime = logger.startOperation(req, 'create_project_document', {
      project_id: uid,
      document_data: logger.sanitize(req.body),
    });

    try {
      if (!uid) {
        next(
          ServiceValidationError.forField('uid', 'Project ID is required', {
            operation: 'create_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      // Reject null / array / primitive bodies before building the request payload.
      if (req.body === null || typeof req.body !== 'object' || Array.isArray(req.body)) {
        next(
          ServiceValidationError.forField('body', 'Request body must be a JSON object', {
            operation: 'create_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      const data: CreateProjectDocumentRequest = req.body as CreateProjectDocumentRequest;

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
      // Validate parent_uid shape so upstream can't be sent a malformed identifier.
      // Mirrors the check in uploadProjectDocument (folder_uid query param).
      const trimmedParentUid = data.parent_uid?.trim();
      if (trimmedParentUid && !FOLDER_UID_PATTERN.test(trimmedParentUid)) {
        fieldErrors['parent_uid'] = 'parent_uid must be a valid UUID';
      }
      // Normalize back to the trimmed value so upstream receives the canonical UUID,
      // not whitespace-padded input. Empty/undefined stays untouched.
      data.parent_uid = trimmedParentUid || undefined;

      if (Object.keys(fieldErrors).length > 0) {
        next(
          ServiceValidationError.fromFieldErrors(fieldErrors, 'Validation failed', {
            operation: 'create_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      const newDocument = await this.projectService.createProjectDocument(req, uid, data);

      logger.success(req, 'create_project_document', startTime, {
        project_id: uid,
        document_uid: newDocument.uid,
      });

      res.status(201).json(newDocument);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /projects/:uid/documents/upload
   *
   * Receives a raw binary file body, forwards as multipart/form-data to the
   * project service. Metadata passed as query params: name, file_name,
   * content_type, file_size, description?, folder_uid?
   */
  public async uploadProjectDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid } = req.params;
    // Prevents type confusion via repeated query-string keys (e.g. file_size[]=1).
    const name = getStringQueryParam(req, 'name');
    const fileName = getStringQueryParam(req, 'file_name');
    const contentType = getStringQueryParam(req, 'content_type');
    const fileSize = getStringQueryParam(req, 'file_size');
    const description = getStringQueryParam(req, 'description');
    const folderUid = getStringQueryParam(req, 'folder_uid');

    const startTime = logger.startOperation(req, 'upload_project_document', {
      project_id: uid,
      file_name: fileName,
      file_size: fileSize,
      content_type: contentType,
      folder_uid: folderUid,
    });

    try {
      if (!uid) {
        next(
          ServiceValidationError.forField('uid', 'Project ID is required', {
            operation: 'upload_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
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
        next(
          ServiceValidationError.fromFieldErrors(fieldErrors, 'Upload request validation failed', {
            operation: 'upload_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      const fileBuffer = req.body as Buffer;
      const fileSizeNum = parseInt(fileSize!, 10);

      if (isNaN(fileSizeNum) || fileSizeNum <= 0) {
        next(
          ServiceValidationError.forField('file_size', 'File size must be a positive number', {
            operation: 'upload_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
        next(
          ServiceValidationError.forField('body', 'Request body must contain file data', {
            operation: 'upload_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      // Reject if reported size doesn't match the actual body length.
      if (fileSizeNum !== fileBuffer.length) {
        next(
          ServiceValidationError.forField('file_size', `Reported file_size (${fileSizeNum}) does not match request body length (${fileBuffer.length})`, {
            operation: 'upload_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      // Server-side allowlist check — frontend allowlist can be bypassed by direct API calls.
      if (!isFileTypeAllowed(contentType!, trimmedFileName!, ALLOWED_FILE_TYPES)) {
        next(
          ServiceValidationError.forField('content_type', `File type "${contentType}" is not allowed`, {
            operation: 'upload_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      // Reject path-traversal patterns in the filename so upstream can't be tricked into
      // writing or referencing files outside the project scope, and control characters / quotes
      // that would break out of the multipart part's Content-Disposition filename parameter.
      if (!isSafeUploadFileName(trimmedFileName!)) {
        next(
          ServiceValidationError.forField('file_name', 'File name contains invalid characters', {
            operation: 'upload_project_document',
            service: 'project_controller',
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
            operation: 'upload_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      const uploadData: UploadProjectDocumentRequest = {
        name: trimmedName!,
        file_name: trimmedFileName!,
        content_type: contentType!,
        file_size: fileSizeNum,
        ...(description && { description }),
        ...(trimmedFolderUid && { folder_uid: trimmedFolderUid }),
      };

      const result = await this.projectService.uploadProjectDocument(req, uid, fileBuffer, uploadData);

      logger.success(req, 'upload_project_document', startTime, {
        project_id: uid,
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
   * GET /projects/:uid/documents/:documentId/download
   *
   * Streams the file binary from the upstream project service straight to the
   * browser with `Content-Disposition: attachment` (RFC 5987 encoded). The BFF
   * never buffers the whole payload — important under concurrent downloads given
   * the 100MB upload limit.
   */
  public async downloadProjectDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, documentId } = req.params;
    const startTime = logger.startOperation(req, 'download_project_document', {
      project_id: uid,
      document_id: documentId,
    });

    try {
      // uid/documentId are interpolated directly into the upstream request path — reject
      // anything that isn't a UUID before it reaches the proxy layer, or a crafted id can
      // traverse/retarget the upstream call (linuxfoundation/lfx-self-serve-ops#434).
      if (!uid || !isUuid(uid)) {
        next(
          ServiceValidationError.forField('uid', 'Project ID must be a valid UUID', {
            operation: 'download_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      if (!documentId || !isUuid(documentId)) {
        next(
          ServiceValidationError.forField('documentId', 'Document ID must be a valid UUID', {
            operation: 'download_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      // Fetch metadata and open the upstream stream in parallel.
      const [{ contentType, fileName }, upstream] = await Promise.all([
        this.projectService.getProjectDocumentMetadata(req, uid, documentId),
        this.projectService.getProjectDocumentStream(req, uid, documentId),
      ]);

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', contentDispositionAttachment(fileName));
      const upstreamLength = upstream.headers.get('content-length');
      if (upstreamLength) {
        res.setHeader('Content-Length', upstreamLength);
      }

      // pipeline() propagates stream errors to the catch block instead of hanging.
      await pipeline(Readable.fromWeb(upstream.body as NodeReadableStream<Uint8Array>), res);

      logger.success(req, 'download_project_document', startTime, {
        project_id: uid,
        document_uid: documentId,
        file_name: fileName,
      });
    } catch (error) {
      // Headers already committed — can only end the stream.
      if (res.headersSent) {
        logger.error(req, 'download_project_document', startTime, error, {
          project_id: uid,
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
   * DELETE /projects/:uid/documents/:documentId?type=folder|link|file
   */
  public async deleteProjectDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, documentId } = req.params;
    // Use getStringQueryParam so repeated `?type=folder&type=link` keys can't slip through
    // as an array and bypass the validation below.
    const documentType = getStringQueryParam(req, 'type');
    const validDeleteTypes: readonly string[] = DOCUMENT_DELETE_TYPES;
    const startTime = logger.startOperation(req, 'delete_project_document', {
      project_id: uid,
      document_id: documentId,
      document_type: documentType,
    });

    try {
      // uid/documentId are interpolated directly into the upstream request path — reject
      // anything that isn't a UUID before it reaches the proxy layer, or a crafted id can
      // traverse/retarget the upstream call (linuxfoundation/lfx-self-serve-ops#434).
      if (!uid || !isUuid(uid)) {
        next(
          ServiceValidationError.forField('uid', 'Project ID must be a valid UUID', {
            operation: 'delete_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      if (!documentId || !isUuid(documentId)) {
        next(
          ServiceValidationError.forField('documentId', 'Document ID must be a valid UUID', {
            operation: 'delete_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      if (!documentType || !validDeleteTypes.includes(documentType)) {
        const message = !documentType ? 'Document type query parameter is required' : `Document type must be one of: ${validDeleteTypes.join(', ')}`;
        next(
          ServiceValidationError.forField('type', message, {
            operation: 'delete_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      await this.projectService.deleteProjectDocument(req, uid, documentId, documentType as ProjectDocumentType);

      logger.success(req, 'delete_project_document', startTime, {
        project_id: uid,
        document_id: documentId,
        document_type: documentType,
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * PATCH /projects/:uid/documents/:documentId?type=folder|link|file
   * Body: `{ name?, parent_uid? }`. Renames and/or moves the record; `parent_uid: null` moves it to the root.
   */
  public async updateProjectDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { uid, documentId } = req.params;
    // Use getStringQueryParam so repeated `?type=folder&type=link` keys can't slip through as an array and bypass the validation below.
    const documentType = getStringQueryParam(req, 'type');
    const validUpdateTypes: readonly string[] = DOCUMENT_UPDATE_TYPES;
    const startTime = logger.startOperation(req, 'update_project_document', {
      project_id: uid,
      document_id: documentId,
      document_type: documentType,
    });

    try {
      // uid/documentId are interpolated directly into the upstream request path — reject anything that isn't a UUID before it
      // reaches the proxy layer, or a crafted id can traverse/retarget the upstream call (linuxfoundation/lfx-self-serve-ops#434).
      if (!uid || !isUuid(uid)) {
        next(
          ServiceValidationError.forField('uid', 'Project ID must be a valid UUID', {
            operation: 'update_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      if (!documentId || !isUuid(documentId)) {
        next(
          ServiceValidationError.forField('documentId', 'Document ID must be a valid UUID', {
            operation: 'update_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      if (!documentType || !validUpdateTypes.includes(documentType)) {
        const message = !documentType ? 'Document type query parameter is required' : `Document type must be one of: ${validUpdateTypes.join(', ')}`;
        next(
          ServiceValidationError.forField('type', message, {
            operation: 'update_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      const { request, fieldErrors } = parseDocumentUpdateRequest(req.body, documentType as ProjectDocumentType, PROJECT_DOCUMENT_NAME_MAX_LENGTH);
      if (Object.keys(fieldErrors).length > 0) {
        next(
          ServiceValidationError.fromFieldErrors(fieldErrors, 'Validation failed', {
            operation: 'update_project_document',
            service: 'project_controller',
            path: req.path,
          })
        );
        return;
      }

      const updated = await this.projectService.updateProjectDocument(req, uid, documentId, documentType as ProjectDocumentType, request);

      logger.success(req, 'update_project_document', startTime, {
        project_id: uid,
        document_id: documentId,
        document_type: documentType,
      });

      res.status(200).json(updated);
    } catch (error) {
      next(error);
    }
  }

  /** GET /public/api/projects/:id/calendar.ics — PUBLIC meetings (any join restriction); serves both foundation and project lenses. */
  public async getProjectCalendar(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'get_project_calendar', { project_id: id });

    // Validate UID before using in query tags and Content-Disposition header
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) {
      next(ServiceValidationError.forField('id', 'Invalid project ID', { operation: 'get_project_calendar' }));
      return;
    }

    try {
      // `/public/api` is optional-auth, so a session may or may not exist. Fall back to an M2M token
      // when there's no user bearer token, so meeting service calls succeed either way.
      if (!req.bearerToken) {
        req.bearerToken = await generateM2MToken(req);
      }

      // Gate before any meeting fetch. Hidden and unknown UIDs get an empty, unnamed calendar without
      // fetching meetings (lfx-self-serve-ops#437). A transient lookup failure throws instead: an empty
      // 200 would be cached and synced over subscribers' calendars until their client's next poll.
      const project = await this.projectService.getPubliclyDiscoverableProject(req, id);

      const query = { tags: `project_uid:${id}` };

      // Fetch all pages — first-page-only would silently drop meetings beyond the default page size.
      const [upcoming, past] = project
        ? await Promise.all([
            fetchAllMeetingPages((token) => this.meetingService.getMeetings(req, token ? { ...query, page_token: token } : query, 'v1_meeting', false)),
            fetchAllMeetingPages((token) => this.meetingService.getMeetings(req, token ? { ...query, page_token: token } : query, 'v1_past_meeting', false)),
          ])
        : [[], []];

      // Filter PRIVATE meetings from the public feed. Restricted (invited-guests-only) public meetings are
      // still listed so their existence is discoverable; join authorization is enforced separately at join time.
      const allMeetings = [...upcoming, ...past].filter((m) => m.visibility === MeetingVisibility.PUBLIC);
      const events = meetingsToVEvents(allMeetings);
      const ics = buildVCalendar(events, '-//LFX//Project Calendar//EN', project?.name);

      logger.success(req, 'get_project_calendar', startTime, {
        project_id: id,
        event_count: events.length,
        filtered_out: upcoming.length + past.length - allMeetings.length,
        discoverable: !!project,
      });

      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="project-${id}.ics"`);
      res.setHeader('Cache-Control', 'public, max-age=900'); // 15 minutes — reduces load from calendar clients polling every 15-60 minutes
      res.send(ics);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /public/api/projects/:id/meetings — PUBLIC meetings for the project calendar page (by UID or slug).
   * Optional `committee` query param scopes the feed to a single committee within the project.
   */
  public async getProjectMeetings(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const committeeUid = getStringQueryParam(req, 'committee');
    const startTime = logger.startOperation(req, 'get_project_meetings', { project_id: id, committee_uid: committeeUid });

    if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) {
      next(ServiceValidationError.forField('id', 'Invalid project ID', { operation: 'get_project_meetings' }));
      return;
    }

    if (committeeUid && !isUuid(committeeUid)) {
      next(ServiceValidationError.forField('committee', 'Invalid committee ID', { operation: 'get_project_meetings' }));
      return;
    }

    try {
      // Public route has no session — obtain M2M token so meeting/project service calls succeed.
      if (!req.bearerToken) {
        req.bearerToken = await generateM2MToken(req);
      }

      const isProjectUid = isUuid(id);
      if (!isProjectUid) {
        // Unknown, hidden, and temporarily unresolvable slugs share a non-cacheable not-found response.
        res.setHeader('Cache-Control', 'no-store');
      }

      const projectUid = await this.resolveProjectIdentifier(req, id);

      // Gate before fan-out. A slug metadata failure must not differ from an unknown slug; UID failures
      // still propagate rather than serving a cacheable empty feed (lfx-self-serve-ops#437).
      const project = await this.projectService.getPubliclyDiscoverableProject(req, projectUid).catch((error: unknown) => {
        if (isProjectUid) {
          throw error;
        }
        logger.warning(req, 'get_project_meetings', 'Project lookup failed; answering slug as not found', { project_uid: projectUid, err: error });
        return null;
      });
      if (!project) {
        if (!isProjectUid) {
          throw this.projectNotFoundError(id);
        }
        logger.success(req, 'get_project_meetings', startTime, {
          project_id: id,
          committee_uid: committeeUid,
          meeting_count: 0,
          discoverable: false,
        });
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.json({ meetings: [], total: 0, project: { uid: projectUid, name: '', logo_url: null } } satisfies PublicProjectMeetingsResponse);
        return;
      }

      const query = committeeUid ? { tags_all: [`project_uid:${projectUid}`, `committee_uid:${committeeUid}`] } : { tags: `project_uid:${projectUid}` };

      const [upcoming, past, publicCommitteeUids] = await Promise.all([
        fetchAllMeetingPages((token) => this.meetingService.getMeetings(req, token ? { ...query, page_token: token } : query, 'v1_meeting', false)),
        fetchAllMeetingPages((token) => this.meetingService.getMeetings(req, token ? { ...query, page_token: token } : query, 'v1_past_meeting', false)),
        this.getPublicCommitteeUids(req, projectUid),
      ]);

      // A committee the public directory does not list is not a valid filter here. Serving it would let an
      // anonymous caller confirm which meetings belong to a non-public group, which is the correlation the
      // UID projection below is meant to prevent — so answer as though the group simply has no meetings.
      if (committeeUid && !publicCommitteeUids.has(committeeUid)) {
        logger.success(req, 'get_project_meetings', startTime, {
          project_id: id,
          committee_uid: committeeUid,
          meeting_count: 0,
          rejected_non_public_committee: true,
        });
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.json({
          meetings: [],
          total: 0,
          project: { uid: projectUid, name: project.name, logo_url: project.logo_url || null },
        } satisfies PublicProjectMeetingsResponse);
        return;
      }

      // Filter PRIVATE meetings from the public feed. Restricted (invited-guests-only) public meetings are
      // still listed so their existence is discoverable; join authorization is enforced separately at join time.
      // The projection is an allowlist, not a strip: this is an unauthenticated bulk-export endpoint, so
      // credentials (password/passcode/host_key/zoom_config) and organizer PII (created_by/owner/organizers)
      // must stay out of the payload even as new Meeting fields land upstream (LFXV2-2802).
      const isPublic = (m: Meeting | PastMeeting): boolean => m.visibility === MeetingVisibility.PUBLIC;
      // Past rows are one per occurrence, so they skip the series agenda rather than repeat it per row.
      const meetings: PublicCalendarMeeting[] = [
        ...upcoming.filter(isPublic).map((m) => this.toPublicCalendarMeeting(m, publicCommitteeUids, true)),
        ...past.filter(isPublic).map((m) => this.toPublicCalendarMeeting(m, publicCommitteeUids, false)),
      ];
      const response: PublicProjectMeetingsResponse = {
        meetings,
        total: meetings.length,
        project: { uid: projectUid, name: project.name, logo_url: project.logo_url || null },
      };

      logger.success(req, 'get_project_meetings', startTime, {
        project_id: id,
        committee_uid: committeeUid,
        meeting_count: meetings.length,
      });

      // Shorter than calendar.ics's 15 minutes: calendar clients poll the ICS feed on their own schedule,
      // while this feed backs an interactive page where a newly scheduled meeting should surface quickly.
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /public/api/projects/:slug/lens-redirect/:resource — 302 to the lens-prefixed
   * resource page for email deep links (votes, meetings, …). The lens is derived from the
   * project's own attributes (computeIsFoundation), not the recipient's active lens, so a
   * foundation project lands on /foundation/<resource> and a non-foundation on
   * /project/<resource>. `:resource` is allowlisted (LENS_REDIRECT_RESOURCES) so it can never
   * become an arbitrary/open redirect. Falls back to the flat /<resource> route when the slug
   * is unresolvable, the project is not publicly discoverable (lfx-self-serve-ops#437), or the fetch fails.
   * Anonymous access — no user session; M2M upstream.
   */
  public async getLensRedirect(req: Request, res: Response, next: NextFunction): Promise<void> {
    const slug = req.params['slug'] ?? '';
    const resource = req.params['resource'] ?? '';
    const startTime = logger.startOperation(req, 'get_lens_redirect', { project_slug: slug, resource });

    if (!slug || !/^[A-Za-z0-9_-]+$/.test(slug)) {
      next(ServiceValidationError.forField('slug', 'Invalid project slug', { operation: 'get_lens_redirect' }));
      return;
    }
    if (!LENS_REDIRECT_RESOURCES.has(resource)) {
      next(ServiceValidationError.forField('resource', 'Unsupported lens resource', { operation: 'get_lens_redirect' }));
      return;
    }

    try {
      if (!req.bearerToken) {
        req.bearerToken = await generateM2MToken(req);
      }

      const slugToId = await this.projectService.getProjectIdBySlug(req, slug);
      if (!slugToId.exists) {
        logger.warning(req, 'get_lens_redirect', 'Slug not found; redirecting to flat resource route', { slug, resource });
        logger.success(req, 'get_lens_redirect', startTime, { project_slug: slug, resource, fallback: 'slug_not_found' });
        res.setHeader('Cache-Control', 'no-store');
        res.redirect(302, `/${resource}?project=${encodeURIComponent(slug)}`);
        return;
      }

      // A hidden project takes the unknown-slug path, so the redirect gives no foundation-vs-project signal.
      const project = await this.projectService.getPubliclyDiscoverableProject(req, slugToId.uid);
      if (!project) {
        logger.success(req, 'get_lens_redirect', startTime, { project_slug: slug, resource, fallback: 'not_discoverable' });
        res.setHeader('Cache-Control', 'no-store');
        res.redirect(302, `/${resource}?project=${encodeURIComponent(slug)}`);
        return;
      }

      const lens = computeIsFoundation(project) ? 'foundation' : 'project';

      logger.success(req, 'get_lens_redirect', startTime, { project_slug: slug, resource, lens });

      res.setHeader('Cache-Control', 'no-store');
      res.redirect(302, `/${lens}/${resource}?project=${encodeURIComponent(slug)}`);
    } catch (error) {
      // Unresolvable slug or fetch failure — fall back to the flat resource route rather than
      // surfacing an error to an email-link recipient.
      logger.warning(req, 'get_lens_redirect', 'Falling back to flat resource route after error', {
        project_slug: slug,
        resource,
        err: error,
      });
      logger.success(req, 'get_lens_redirect', startTime, { project_slug: slug, resource, fallback: 'error' });
      res.setHeader('Cache-Control', 'no-store');
      res.redirect(302, `/${resource}?project=${encodeURIComponent(slug)}`);
    }
  }

  /**
   * GET /public/api/projects/:identifier/summary — the name, slug, logo and foundation flag the login-free vote page
   * shows as branding. A hidden project (not public, or Formation - Confidential) and an unknown identifier get the
   * same non-cacheable 404, so the route confirms nothing about a project that is not publicly discoverable.
   */
  public async getPublicProjectSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const identifier = req.params['identifier'] ?? '';
    const startTime = logger.startOperation(req, 'get_public_project_summary', { project_id: maskIdentifierForLogs(identifier) });

    if (!identifier || !/^[A-Za-z0-9_-]+$/.test(identifier)) {
      next(ServiceValidationError.forField('identifier', 'Invalid project identifier', { operation: 'get_public_project_summary' }));
      return;
    }

    try {
      if (!req.bearerToken) {
        req.bearerToken = await generateM2MToken(req);
      }

      // Misses and hidden projects must never be cached; only a discoverable project's summary is (set below).
      res.setHeader('Cache-Control', 'no-store');

      const isProjectUid = isUuid(identifier);
      const projectUid = await this.resolveProjectIdentifier(req, identifier);

      // Slug metadata failures read as an unknown slug; UID failures still propagate (lfx-self-serve-ops#437).
      const project = await this.projectService.getPubliclyDiscoverableProject(req, projectUid).catch((error: unknown) => {
        if (isProjectUid) {
          throw error;
        }
        logger.warning(req, 'get_public_project_summary', 'Project lookup failed; answering slug as not found', { project_uid: projectUid, err: error });
        return null;
      });
      if (!project) {
        throw this.projectNotFoundError(identifier);
      }

      const summary: PublicProjectSummary = {
        name: project.name,
        slug: project.slug,
        logo_url: project.logo_url || null,
        is_foundation: computeIsFoundation(project),
      };

      logger.success(req, 'get_public_project_summary', startTime, { project_uid: projectUid });

      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(summary);
    } catch (error) {
      next(error);
    }
  }

  /** Resolves a project route param that may be a UID or a slug down to a UID. */
  private async resolveProjectIdentifier(req: Request, identifier: string): Promise<string> {
    if (isUuid(identifier)) {
      return identifier;
    }
    const result = await this.projectService.getProjectIdBySlug(req, identifier);
    if (!result.exists || !result.uid) {
      throw this.projectNotFoundError(identifier);
    }
    return result.uid;
  }

  /** The not-found error for an unknown project identifier — also thrown for a hidden one, so the two are indistinguishable. */
  private projectNotFoundError(identifier: string): ResourceNotFoundError {
    return new ResourceNotFoundError('Project', identifier, {
      operation: 'resolve_project_identifier',
      service: 'project_controller',
      path: `/projects/${identifier}`,
    });
  }

  /**
   * UIDs of this project's committees that the public group directory lists — the same `public` filter
   * `getPublicGroupsByProject` applies, so the two surfaces cannot disagree on what is publicly visible.
   *
   * Fails closed: a committee-service error yields an empty set, so the feed degrades to an unlabelled
   * calendar rather than falling back to publishing every association. The directory powering the client's
   * labels comes from the same service, so it is unavailable in that window too.
   */
  private async getPublicCommitteeUids(req: Request, projectUid: string): Promise<ReadonlySet<string>> {
    try {
      const committees = await this.committeeService.getCommittees(req, { tags: `project_uid:${projectUid}` }, { skipMailingListEnrichment: true });
      return new Set(committees.filter((committee) => committee.public && committee.uid).map((committee) => committee.uid));
    } catch (error) {
      logger.warning(req, 'get_project_meetings', 'Public committee lookup failed; serving the calendar without group attribution', {
        project_uid: projectUid,
        err: error,
      });
      return new Set<string>();
    }
  }

  /**
   * Projects an indexed `v1_meeting` / `v1_past_meeting` record onto the credential-free shape served
   * by `GET /public/api/projects/:id/meetings`. Field-by-field allowlist, deliberately not a spread with
   * deletes — anything not named here can never reach an anonymous caller.
   */
  private toPublicCalendarMeeting(meeting: Meeting | PastMeeting, publicCommitteeUids: ReadonlySet<string>, withDescription: boolean): PublicCalendarMeeting {
    const pastRow = meeting as Partial<PastMeeting>;
    const liveRow = meeting as Partial<Meeting>;
    const recurrence = meeting.recurrence;
    return {
      id: meeting.id,
      title: meeting.title,
      start_time: meeting.start_time,
      duration: meeting.duration,
      timezone: meeting.timezone,
      meeting_type: meeting.meeting_type ?? null,
      restricted: !!meeting.restricted,
      recurrence: recurrence
        ? {
            type: recurrence.type,
            repeat_interval: recurrence.repeat_interval,
            weekly_days: recurrence.weekly_days,
            monthly_day: recurrence.monthly_day,
            monthly_week: recurrence.monthly_week,
            monthly_week_day: recurrence.monthly_week_day,
            end_date_time: recurrence.end_date_time,
            end_times: recurrence.end_times,
          }
        : null,
      // Same rule as GET /public/api/meetings/:id: an invite-only agenda is for invited guests only.
      ...(withDescription && !meeting.restricted && meeting.description ? { description: meeting.description } : {}),
      occurrences: (meeting.occurrences ?? []).map((occurrence) => ({
        occurrence_id: occurrence.occurrence_id,
        start_time: occurrence.start_time,
        // Indexed occurrences omit duration when there is no per-occurrence override; resolve it here
        // so the wire payload honors MeetingOccurrenceSummary's required `duration` for every consumer.
        duration: occurrence.duration ?? meeting.duration,
        status: occurrence.status,
      })),
      cancelled_occurrences: meeting.cancelled_occurrences,
      next_occurrence_start_time: liveRow.next_occurrence_start_time || undefined,
      scheduled_start_time: pastRow.scheduled_start_time,
      meeting_and_occurrence_id: pastRow.meeting_and_occurrence_id,
      // Restricted to committees the public group directory lists, and UIDs only. A PUBLIC meeting can be
      // associated with a non-public committee; publishing that committee's UID would let an anonymous
      // caller correlate meetings by a group the directory deliberately hides, and its name would put a
      // hidden group's label on the feed. Clients label from the directory, so a filtered UID would have
      // been unusable to them anyway.
      committee_uids: [
        ...new Set((meeting.committees ?? []).map((committee) => committee.uid).filter((uid): uid is string => !!uid && publicCommitteeUids.has(uid))),
      ],
    };
  }
}
