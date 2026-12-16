// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MailingListSyncDirection, SyncMemberType } from '@lfx-one/shared/enums';
import {
  CreateGroupsIOServiceRequest,
  CreateMailingListMemberRequest,
  CreateMailingListRequest,
  SyncApplyRequest,
  SyncDiffAdd,
  SyncDiffRemove,
  UpdateGroupsIOServiceRequest,
  UpdateMailingListMemberRequest,
} from '@lfx-one/shared/interfaces';
import { HTTP_HEADERS, MAILING_LIST_ARTIFACT_NAME_MAX_LENGTH, MY_MAILING_LISTS_GROUP_LOOKUP_FAILED_HEADER } from '@lfx-one/shared/constants';
import { isMailingListId, isUuid } from '@lfx-one/shared/utils';
import { NextFunction, Request, Response } from 'express';

import { ServiceValidationError } from '../errors';
import { DocumentService } from '../services/document.service';
import { logger } from '../services/logger.service';
import { MailingListService } from '../services/mailing-list.service';

/**
 * Controller for handling mailing list HTTP requests
 */
export class MailingListController {
  private mailingListService: MailingListService = new MailingListService();
  private documentService: DocumentService = new DocumentService();

  // ============================================
  // Groups.io Service Endpoints
  // ============================================

  /**
   * GET /mailing-lists/services
   */
  public async getServices(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_groupsio_services', {
      query_params: logger.sanitize(req.query as Record<string, unknown>),
    });

    try {
      const services = await this.mailingListService.getServices(req, req.query);

      logger.success(req, 'get_groupsio_services', startTime, {
        service_count: services.length,
      });

      res.json(services);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /mailing-lists/services/count
   */
  public async getServicesCount(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_groupsio_services_count', {
      query_params: logger.sanitize(req.query as Record<string, unknown>),
    });

    try {
      const count = await this.mailingListService.getServicesCount(req, req.query);

      logger.success(req, 'get_groupsio_services_count', startTime, {
        count,
      });

      res.json({ count });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /mailing-lists/services/inherited?project_uid=
   */
  public async getInheritedServices(req: Request, res: Response, next: NextFunction): Promise<void> {
    const projectUid = typeof req.query['project_uid'] === 'string' ? req.query['project_uid'] : '';
    const startTime = logger.startOperation(req, 'get_inherited_groupsio_services', { project_uid: projectUid });

    try {
      if (!projectUid) {
        next(
          ServiceValidationError.forField('project_uid', 'project_uid is required', {
            operation: 'get_inherited_groupsio_services',
            service: 'mailing_list_controller',
            path: req.path,
          })
        );
        return;
      }

      const services = await this.mailingListService.getInheritedServices(req, projectUid);

      logger.success(req, 'get_inherited_groupsio_services', startTime, { project_uid: projectUid, service_count: services.length });

      res.json(services);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /mailing-lists/services/:id
   */
  public async getServiceById(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'get_groupsio_service_by_id', {
      service_id: id,
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Service ID is required', {
          operation: 'get_groupsio_service_by_id',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const service = await this.mailingListService.getServiceById(req, id);

      logger.success(req, 'get_groupsio_service_by_id', startTime, {
        service_id: id,
        service_type: service.type,
      });

      res.json(service);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /mailing-lists/services
   */
  public async createService(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'create_groupsio_service', {
      service_data: logger.sanitize(req.body),
    });

    try {
      const serviceData: CreateGroupsIOServiceRequest = req.body;
      const newService = await this.mailingListService.createService(req, serviceData);

      logger.success(req, 'create_groupsio_service', startTime, {
        service_id: newService.uid,
        service_type: newService.type,
      });

      res.status(201).json(newService);
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /mailing-lists/services/:id
   */
  public async updateService(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'update_groupsio_service', {
      service_id: id,
      update_data: logger.sanitize(req.body),
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Service ID is required', {
          operation: 'update_groupsio_service',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const updateData: UpdateGroupsIOServiceRequest = req.body;
      const updatedService = await this.mailingListService.updateService(req, id, updateData);

      logger.success(req, 'update_groupsio_service', startTime, {
        service_id: id,
      });

      res.json(updatedService);
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /mailing-lists/services/:id
   */
  public async deleteService(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'delete_groupsio_service', {
      service_id: id,
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Service ID is required', {
          operation: 'delete_groupsio_service',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      await this.mailingListService.deleteService(req, id);

      logger.success(req, 'delete_groupsio_service', startTime, {
        service_id: id,
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  // ============================================
  // Mailing List Endpoints
  // ============================================

  /**
   * GET /mailing-lists
   */
  public async getMailingLists(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_mailing_lists', {
      query_params: logger.sanitize(req.query as Record<string, unknown>),
    });

    try {
      const mailingLists = await this.mailingListService.getMailingLists(req, req.query);

      logger.success(req, 'get_mailing_lists', startTime, {
        mailing_list_count: mailingLists.length,
      });

      res.json(mailingLists);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /mailing-lists/count
   */
  public async getMailingListsCount(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_mailing_lists_count', {
      query_params: logger.sanitize(req.query as Record<string, unknown>),
    });

    try {
      const count = await this.mailingListService.getMailingListsCount(req, req.query);

      logger.success(req, 'get_mailing_lists_count', startTime, {
        count,
      });

      res.json({ count });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /mailing-lists/my-mailing-lists
   */
  public async getMyMailingLists(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_my_mailing_lists');

    try {
      const { mailingLists, committeeLookupFailed } = await this.mailingListService.getMyMailingLists(req);

      logger.success(req, 'get_my_mailing_lists', startTime, {
        mailing_list_count: mailingLists.length,
      });

      if (committeeLookupFailed) {
        res.setHeader(MY_MAILING_LISTS_GROUP_LOOKUP_FAILED_HEADER, 'true');
      }
      res.json(mailingLists);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /mailing-lists/:id
   */
  public async getMailingListById(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'get_mailing_list_by_id', {
      mailing_list_id: id,
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Mailing List ID is required', {
          operation: 'get_mailing_list_by_id',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // The ETag is an extra upstream read, so only an editing client asks for it (`include_etag=true`). It reads the source record by
      // this id, so the id is checked first.
      const wantsEtag = req.query['include_etag'] === 'true';
      if (wantsEtag && !isMailingListId(id)) {
        next(
          ServiceValidationError.forField('id', 'Mailing List ID is invalid', {
            operation: 'get_mailing_list_by_id',
            service: 'mailing_list_controller',
            path: req.path,
          })
        );
        return;
      }

      let etag: string | undefined;
      const mailingList = await this.mailingListService.getMailingListById(req, id, wantsEtag ? { onEtag: (value) => (etag = value) } : undefined);

      logger.success(req, 'get_mailing_list_by_id', startTime, {
        mailing_list_id: id,
        mailing_list_type: mailingList.type,
      });

      this.setEtagHeaders(res, etag);
      res.json(mailingList);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /mailing-lists
   */
  public async createMailingList(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'create_mailing_list', {
      mailing_list_data: logger.sanitize(req.body),
    });

    try {
      const mailingListData: CreateMailingListRequest = req.body;
      const newMailingList = await this.mailingListService.createMailingList(req, mailingListData);

      logger.success(req, 'create_mailing_list', startTime, {
        mailing_list_uid: newMailingList.uid,
        mailing_list_type: newMailingList.type,
      });

      res.status(201).json(newMailingList);
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /mailing-lists/:id
   */
  public async updateMailingList(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'update_mailing_list', {
      mailing_list_id: id,
      update_data: logger.sanitize(req.body),
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Mailing List ID is required', {
          operation: 'update_mailing_list',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const updateData: Partial<CreateMailingListRequest> = req.body;
      const updatedMailingList = await this.mailingListService.updateMailingList(req, id, updateData, req.get(HTTP_HEADERS.IF_MATCH));

      logger.success(req, 'update_mailing_list', startTime, {
        mailing_list_id: id,
      });

      res.json(updatedMailingList);
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /mailing-lists/:id
   */
  public async deleteMailingList(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'delete_mailing_list', {
      mailing_list_id: id,
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Mailing List ID is required', {
          operation: 'delete_mailing_list',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      await this.mailingListService.deleteMailingList(req, id);

      logger.success(req, 'delete_mailing_list', startTime, {
        mailing_list_id: id,
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  // ============================================
  // Committee ↔ Mailing List Sync Endpoints
  // ============================================

  /**
   * GET /mailing-lists/:id/sync-diff
   */
  public async getSyncDiff(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'get_sync_diff', {
      mailing_list_id: id,
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Mailing List ID is required', {
          operation: 'get_sync_diff',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const direction = this.parseDirectionQuery(req, next, 'get_sync_diff');
      if (direction === null) return;

      const diff = await this.mailingListService.getSyncDiff(req, id, direction);

      logger.success(req, 'get_sync_diff', startTime, {
        mailing_list_id: id,
      });

      res.json(diff);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /mailing-lists/:id/sync-apply
   */
  public async applySyncDiff(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'apply_sync_diff', {
      mailing_list_id: id,
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Mailing List ID is required', {
          operation: 'apply_sync_diff',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const applyRequest = this.parseSyncApplyRequest(req, next);
      if (!applyRequest) return;

      const result = await this.mailingListService.applySyncDiff(req, id, applyRequest);

      logger.success(req, 'apply_sync_diff', startTime, {
        mailing_list_id: id,
      });

      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /mailing-lists/:id/sync-diff/start
   */
  public async startSyncDiff(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'start_sync_diff', {
      mailing_list_id: id,
    });

    try {
      if (!id) {
        next(
          ServiceValidationError.forField('id', 'Mailing List ID is required', {
            operation: 'start_sync_diff',
            service: 'mailing_list_controller',
            path: req.path,
          })
        );
        return;
      }

      const direction = this.parseDirectionQuery(req, next, 'start_sync_diff');
      if (direction === null) return;

      const start = await this.mailingListService.startSyncDiff(req, id, direction);

      logger.success(req, 'start_sync_diff', startTime, {
        mailing_list_id: id,
        job_id: start.job_id,
      });

      res.json(start);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /mailing-lists/:id/sync-diff/:jobId/status
   */
  public async getSyncDiffStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, jobId } = req.params;
    const startTime = logger.startOperation(req, 'get_sync_diff_status', {
      mailing_list_id: id,
      job_id: jobId,
    });

    try {
      if (!id || !jobId) {
        next(
          ServiceValidationError.forField(!id ? 'id' : 'jobId', 'Mailing List ID and job ID are required', {
            operation: 'get_sync_diff_status',
            service: 'mailing_list_controller',
            path: req.path,
          })
        );
        return;
      }

      const direction = this.parseDirectionQuery(req, next, 'get_sync_diff_status');
      if (direction === null) return;

      const status = await this.mailingListService.getSyncDiffStatus(req, id, jobId, direction);

      logger.success(req, 'get_sync_diff_status', startTime, {
        mailing_list_id: id,
        job_id: jobId,
        status: status.status,
      });

      res.json(status);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /mailing-lists/:id/sync-apply/start
   */
  public async startSyncApply(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'start_sync_apply', {
      mailing_list_id: id,
    });

    try {
      if (!id) {
        next(
          ServiceValidationError.forField('id', 'Mailing List ID is required', {
            operation: 'start_sync_apply',
            service: 'mailing_list_controller',
            path: req.path,
          })
        );
        return;
      }

      const applyRequest = this.parseSyncApplyRequest(req, next);
      if (!applyRequest) return;

      const start = await this.mailingListService.startSyncApply(req, id, applyRequest);

      logger.success(req, 'start_sync_apply', startTime, {
        mailing_list_id: id,
        job_id: start.job_id,
      });

      res.json(start);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /mailing-lists/:id/sync-apply/:jobId/status
   */
  public async getSyncApplyStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, jobId } = req.params;
    const startTime = logger.startOperation(req, 'get_sync_apply_status', {
      mailing_list_id: id,
      job_id: jobId,
    });

    try {
      if (!id || !jobId) {
        next(
          ServiceValidationError.forField(!id ? 'id' : 'jobId', 'Mailing List ID and job ID are required', {
            operation: 'get_sync_apply_status',
            service: 'mailing_list_controller',
            path: req.path,
          })
        );
        return;
      }

      const status = await this.mailingListService.getSyncApplyStatus(req, id, jobId);

      logger.success(req, 'get_sync_apply_status', startTime, {
        mailing_list_id: id,
        job_id: jobId,
        status: status.status,
      });

      res.json(status);
    } catch (error) {
      next(error);
    }
  }

  // ============================================
  // Mailing List Member Endpoints
  // ============================================

  /**
   * GET /mailing-lists/:id/members
   */
  public async getMembers(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'get_mailing_list_members', {
      mailing_list_id: id,
      query_params: logger.sanitize(req.query as Record<string, unknown>),
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Mailing List ID is required', {
          operation: 'get_mailing_list_members',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const members = await this.mailingListService.getMembers(req, id, req.query);

      logger.success(req, 'get_mailing_list_members', startTime, {
        mailing_list_id: id,
        member_count: members.length,
      });

      res.json(members);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /mailing-lists/:id/members/count
   */
  public async getMembersCount(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'get_mailing_list_members_count', {
      mailing_list_id: id,
      query_params: logger.sanitize(req.query as Record<string, unknown>),
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Mailing List ID is required', {
          operation: 'get_mailing_list_members_count',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const count = await this.mailingListService.getMembersCount(req, id, req.query);

      logger.success(req, 'get_mailing_list_members_count', startTime, {
        mailing_list_id: id,
        count,
      });

      res.json({ count });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /mailing-lists/:id/members/:memberId
   */
  public async getMemberById(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, memberId } = req.params;
    const startTime = logger.startOperation(req, 'get_mailing_list_member_by_id', {
      mailing_list_id: id,
      member_id: memberId,
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Mailing List ID is required', {
          operation: 'get_mailing_list_member_by_id',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      if (!memberId) {
        const validationError = ServiceValidationError.forField('memberId', 'Member ID is required', {
          operation: 'get_mailing_list_member_by_id',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      let etag: string | undefined;
      const member = await this.mailingListService.getMemberById(req, id, memberId, { onEtag: (value) => (etag = value) });

      logger.success(req, 'get_mailing_list_member_by_id', startTime, {
        mailing_list_id: id,
        member_id: memberId,
      });

      this.setEtagHeaders(res, etag);
      res.json(member);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /mailing-lists/:id/members
   */
  public async createMember(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'create_mailing_list_member', {
      mailing_list_id: id,
      member_data: logger.sanitize(req.body),
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Mailing List ID is required', {
          operation: 'create_mailing_list_member',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const memberData: CreateMailingListMemberRequest = req.body;
      const newMember = await this.mailingListService.createMember(req, id, memberData);

      logger.success(req, 'create_mailing_list_member', startTime, {
        mailing_list_id: id,
        member_id: newMember.uid,
      });

      res.status(201).json(newMember);
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /mailing-lists/:id/members/:memberId
   */
  public async updateMember(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, memberId } = req.params;
    const startTime = logger.startOperation(req, 'update_mailing_list_member', {
      mailing_list_id: id,
      member_id: memberId,
      update_data: logger.sanitize(req.body),
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Mailing List ID is required', {
          operation: 'update_mailing_list_member',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      if (!memberId) {
        const validationError = ServiceValidationError.forField('memberId', 'Member ID is required', {
          operation: 'update_mailing_list_member',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const updateData: UpdateMailingListMemberRequest = req.body;
      const updatedMember = await this.mailingListService.updateMember(req, id, memberId, updateData, req.get(HTTP_HEADERS.IF_MATCH));

      logger.success(req, 'update_mailing_list_member', startTime, {
        mailing_list_id: id,
        member_id: memberId,
      });

      res.json(updatedMember);
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /mailing-lists/:id/members/:memberId
   */
  public async deleteMember(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, memberId } = req.params;
    const startTime = logger.startOperation(req, 'delete_mailing_list_member', {
      mailing_list_id: id,
      member_id: memberId,
    });

    try {
      if (!id) {
        const validationError = ServiceValidationError.forField('id', 'Mailing List ID is required', {
          operation: 'delete_mailing_list_member',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      if (!memberId) {
        const validationError = ServiceValidationError.forField('memberId', 'Member ID is required', {
          operation: 'delete_mailing_list_member',
          service: 'mailing_list_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      await this.mailingListService.deleteMember(req, id, memberId);

      logger.success(req, 'delete_mailing_list_member', startTime, {
        mailing_list_id: id,
        member_id: memberId,
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /mailing-lists/:id/artifacts
   * Lists the documents (files and links) shared on the list. Reading the list first means a user who cannot view it gets the
   * same 404 as the list itself, and supplies the list's group id and writer flag.
   */
  public async getArtifacts(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id } = req.params;
    const startTime = logger.startOperation(req, 'get_mailing_list_artifacts', { mailing_list_id: id });

    try {
      if (!id || !isMailingListId(id)) {
        next(
          ServiceValidationError.forField('id', 'Mailing List ID must be a UUID or a numeric group id', {
            operation: 'get_mailing_list_artifacts',
            service: 'mailing_list_controller',
            path: req.path,
          })
        );
        return;
      }

      const mailingList = await this.mailingListService.getMailingListById(req, id);
      const documents = await this.documentService.getMailingListDocuments(req, mailingList);

      logger.success(req, 'get_mailing_list_artifacts', startTime, { mailing_list_id: id, document_count: documents.length });

      res.json(documents);
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /mailing-lists/:id/artifacts/:artifactId
   * Body: `{ name }`. Sets the display name of a document shared on the list; the Groups.io filename or link is never changed.
   */
  public async updateArtifact(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, artifactId } = req.params;
    const startTime = logger.startOperation(req, 'update_mailing_list_artifact', { mailing_list_id: id, artifact_id: artifactId });

    try {
      if (!this.validateArtifactIds(req, next, 'update_mailing_list_artifact')) {
        return;
      }

      const body: unknown = req.body;
      const name = typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>)['name'] : undefined;
      const unknownKeys = typeof body === 'object' && body !== null ? Object.keys(body).filter((key) => key !== 'name') : [];
      if (typeof name !== 'string' || !name.trim()) {
        next(
          ServiceValidationError.forField('name', 'Name is required', {
            operation: 'update_mailing_list_artifact',
            service: 'mailing_list_controller',
            path: req.path,
          })
        );
        return;
      }
      if (unknownKeys.length > 0) {
        next(
          ServiceValidationError.forField(unknownKeys[0], 'This field cannot be edited', {
            operation: 'update_mailing_list_artifact',
            service: 'mailing_list_controller',
            path: req.path,
          })
        );
        return;
      }
      if (name.trim().length > MAILING_LIST_ARTIFACT_NAME_MAX_LENGTH) {
        next(
          ServiceValidationError.forField('name', `Name must be ${MAILING_LIST_ARTIFACT_NAME_MAX_LENGTH} characters or fewer`, {
            operation: 'update_mailing_list_artifact',
            service: 'mailing_list_controller',
            path: req.path,
          })
        );
        return;
      }

      const updated = await this.mailingListService.updateArtifactName(req, id, artifactId, { name: name.trim() });

      logger.success(req, 'update_mailing_list_artifact', startTime, { mailing_list_id: id, artifact_id: artifactId });

      res.status(200).json(updated);
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /mailing-lists/:id/artifacts/:artifactId
   * Removes a document shared on the list from LFX. The message in Groups.io is untouched.
   */
  public async deleteArtifact(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { id, artifactId } = req.params;
    const startTime = logger.startOperation(req, 'delete_mailing_list_artifact', { mailing_list_id: id, artifact_id: artifactId });

    try {
      if (!this.validateArtifactIds(req, next, 'delete_mailing_list_artifact')) {
        return;
      }

      await this.mailingListService.deleteArtifact(req, id, artifactId);

      logger.success(req, 'delete_mailing_list_artifact', startTime, { mailing_list_id: id, artifact_id: artifactId });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  /**
   * Both ids are interpolated directly into the upstream request path, so anything that isn't an id is refused before it
   * reaches the proxy layer. The artifact id is a UUID; the mailing list id is a UUID or, for a list synced from v1, the numeric
   * group id. Calls `next(validationError)` and returns `false` when one is not.
   */
  private validateArtifactIds(req: Request, next: NextFunction, operation: string): boolean {
    const { id, artifactId } = req.params;
    const fields: [string, string, string, (value: string) => boolean][] = [
      ['id', id, 'Mailing List ID must be a UUID or a numeric group id', isMailingListId],
      ['artifactId', artifactId, 'Artifact ID must be a valid UUID', isUuid],
    ];
    for (const [field, value, message, isValid] of fields) {
      if (!value || !isValid(value)) {
        next(ServiceValidationError.forField(field, message, { operation, service: 'mailing_list_controller', path: req.path }));
        return false;
      }
    }
    return true;
  }

  /**
   * Validates and narrows an untyped `req.body` into a {@link SyncApplyRequest}, forwarding only an
   * explicit allowlist of fields upstream. Calls `next(validationError)` and returns `null` on any
   * shape violation — callers must bail out when `null` is returned (#4911 review).
   */
  private parseSyncApplyRequest(req: Request, next: NextFunction): SyncApplyRequest | null {
    const fail = (field: string, message: string): null => {
      next(
        ServiceValidationError.forField(field, message, {
          operation: 'apply_sync_diff',
          service: 'mailing_list_controller',
          path: req.path,
        })
      );
      return null;
    };

    const body = req.body;
    if (body === null || body === undefined || typeof body !== 'object' || Array.isArray(body)) {
      return fail('body', 'Request body must be a JSON object');
    }

    const { committee_uid, adds, removes, direction } = body as Record<string, unknown>;

    if (typeof committee_uid !== 'string' || !committee_uid.trim()) {
      return fail('committee_uid', 'committee_uid is required and must be a non-empty string');
    }
    if (!Array.isArray(adds)) {
      return fail('adds', 'adds must be an array');
    }
    if (!Array.isArray(removes)) {
      return fail('removes', 'removes must be an array');
    }
    const validDirections: string[] = Object.values(MailingListSyncDirection);
    if (direction !== undefined && (typeof direction !== 'string' || !validDirections.includes(direction))) {
      return fail('direction', 'direction must be one of c_to_ml, ml_to_c');
    }

    const parsedAdds: SyncDiffAdd[] = [];
    for (const row of adds) {
      const base = this.parseSyncDiffRowBase(row);
      if (!base) return fail('adds', 'Each add row must have a valid email, member_id, and member_type');
      const name = (row as Record<string, unknown>)['name'];
      parsedAdds.push(typeof name === 'string' && name.trim() ? { ...base, name } : base);
    }

    const parsedRemoves: SyncDiffRemove[] = [];
    for (const row of removes) {
      const remove = this.parseSyncDiffRowBase(row);
      if (!remove) return fail('removes', 'Each remove row must have a valid email, member_id, and member_type');
      parsedRemoves.push(remove);
    }

    return {
      committee_uid: committee_uid.trim(),
      adds: parsedAdds,
      removes: parsedRemoves,
      ...(direction !== undefined ? { direction: direction as MailingListSyncDirection } : {}),
    };
  }

  /** Shape-validates the fields shared by every add/remove row. */
  private parseSyncDiffRowBase(row: unknown): SyncDiffRemove | null {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) return null;

    const { email, member_id, member_type } = row as Record<string, unknown>;
    const validMemberTypes: string[] = Object.values(SyncMemberType);

    if (typeof email !== 'string' || !email.trim()) return null;
    if (typeof member_id !== 'string' || !member_id.trim()) return null;
    if (typeof member_type !== 'string' || !validMemberTypes.includes(member_type)) return null;

    return { email, member_id, member_type: member_type as SyncMemberType };
  }

  /**
   * Validates an optional `?direction=` query param against {@link MailingListSyncDirection}.
   * Returns `undefined` when absent (upstream falls back to the list's own `sync_mode`), the
   * parsed value when valid, or `null` after calling `next(validationError)` on an invalid value —
   * callers must bail out when `null` is returned.
   */
  private parseDirectionQuery(req: Request, next: NextFunction, operation: string): MailingListSyncDirection | undefined | null {
    const raw = req.query['direction'];
    if (raw === undefined) return undefined;

    const validDirections: string[] = Object.values(MailingListSyncDirection);
    if (typeof raw !== 'string' || !validDirections.includes(raw)) {
      next(
        ServiceValidationError.forField('direction', 'direction must be one of c_to_ml, ml_to_c', {
          operation,
          service: 'mailing_list_controller',
          path: req.path,
        })
      );
      return null;
    }

    return raw as MailingListSyncDirection;
  }

  /** Hands the record's ETag to an editing client; the response is per-user and revision-bound, so it is never cached. */
  private setEtagHeaders(res: Response, etag: string | undefined): void {
    if (etag === undefined) return;
    res.set(HTTP_HEADERS.ETAG, etag);
    res.set(HTTP_HEADERS.CACHE_CONTROL, 'no-store');
  }
}
