// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_LENS_EMPLOYEE_VIEW, ORG_PROJECTS_COMPANY_QUERY_PARAM } from '@lfx-one/shared/constants';
import type { OrgLensProjectsFamilyScope } from '@lfx-one/shared/interfaces';
import { isOrgRollUpSegment } from '@lfx-one/shared/utils/org-lens-url.utils';
import { NextFunction, Request, Response } from 'express';

import { ServiceValidationError } from '../errors';
import { parseOrgScope, parseOrgTeamMembers } from '../helpers/org-commit-filters.helper';
import { getOrgLensViewMode } from '../helpers/org-lens-read-access.helper';
import { resolveOrgLensRollUp } from '../helpers/org-lens-roll-up.helper';
import { redactProjectsForEmployeeView, redactWorkspacesForEmployeeView } from '../helpers/org-lens-projects-employee-view.helper';
import { assertOrgUid } from '../helpers/org-uid.helper';
import { getStrictStringQueryParam } from '../helpers/strict-query-param.helper';
import { getStringQueryParam } from '../helpers/validation.helper';
import { logger } from '../services/logger.service';
import { OrgLensProjectsService } from '../services/org-lens-projects.service';
import { OrgRoleGrantsService } from '../services/org-role-grants.service';
import { getEffectiveUsername } from '../utils/auth-helper';

export class OrgLensProjectsController {
  private readonly service = new OrgLensProjectsService();
  private readonly roleGrants = new OrgRoleGrantsService();

  public async getProjects(req: Request, res: Response, next: NextFunction): Promise<void> {
    const orgUid = req.params['orgUid'];
    if (typeof orgUid === 'string' && isOrgRollUpSegment(orgUid)) {
      await this.getFamilyProjects(req, res, next, orgUid);
      return;
    }
    const startTime = logger.startOperation(req, 'get_org_lens_projects', { org_uid: orgUid });

    try {
      assertOrgUid(orgUid, 'get_org_lens_projects');
      const orgScope = parseOrgScope(req, 'get_org_lens_projects');
      const teamMembers = parseOrgTeamMembers(req, 'get_org_lens_projects');
      const response = await this.service.getProjects(
        orgUid,
        getStringQueryParam(req, 'orgName') ?? '',
        this.parseSlugList(getStringQueryParam(req, 'slugs')),
        orgScope,
        teamMembers
      );

      logger.success(req, 'get_org_lens_projects', startTime, {
        org_uid: orgUid,
        org_scope: orgScope,
        team_members: teamMembers,
        project_count: response.projects.length,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json(redactProjectsForEmployeeView(req, orgUid, response));
    } catch (error: unknown) {
      next(error);
    }
  }

  public async searchProjects(req: Request, res: Response, next: NextFunction): Promise<void> {
    const orgUid = req.params['orgUid'];
    const startTime = logger.startOperation(req, 'search_org_lens_projects', { org_uid: orgUid });

    try {
      assertOrgUid(orgUid, 'search_org_lens_projects');
      const response = await this.service.searchProjects(
        orgUid,
        getStringQueryParam(req, 'q') ?? '',
        this.parseSlugList(getStringQueryParam(req, 'excludeSlugs')) ?? []
      );

      logger.success(req, 'search_org_lens_projects', startTime, {
        org_uid: orgUid,
        result_count: response.results.length,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json(response);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async getWorkspaces(req: Request, res: Response, next: NextFunction): Promise<void> {
    const orgUid = req.params['orgUid'];
    const startTime = logger.startOperation(req, 'get_org_lens_project_workspaces', { org_uid: orgUid });

    try {
      assertOrgUid(orgUid, 'get_org_lens_project_workspaces');
      // All employee view (epic #5845): the caller holds no grant on the company, so its workspace records are not readable
      // with their token. They get one read-only default workspace of the company's own projects, written nowhere.
      const employeeView = getOrgLensViewMode(req, orgUid) === ORG_LENS_EMPLOYEE_VIEW;
      const canEdit = employeeView ? false : await this.resolveCanEdit(req, orgUid);
      const response = employeeView ? await this.service.getEmployeeViewWorkspaces(orgUid) : await this.service.getWorkspaces(req, orgUid, canEdit);

      logger.success(req, 'get_org_lens_project_workspaces', startTime, {
        org_uid: orgUid,
        workspace_count: response.workspaces.length,
        can_edit: canEdit,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json(redactWorkspacesForEmployeeView(req, orgUid, response));
    } catch (error: unknown) {
      next(error);
    }
  }

  public async createWorkspace(req: Request, res: Response, next: NextFunction): Promise<void> {
    const orgUid = req.params['orgUid'];
    const startTime = logger.startOperation(req, 'create_org_lens_project_workspace', { org_uid: orgUid });

    try {
      assertOrgUid(orgUid, 'create_org_lens_project_workspace');
      const name = this.readRequiredStringBody(req, 'name', 'create_org_lens_project_workspace');
      const workspace = await this.service.createWorkspace(req, orgUid, name.trim());

      logger.success(req, 'create_org_lens_project_workspace', startTime, {
        org_uid: orgUid,
        workspace_id: workspace.id,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({ workspace });
    } catch (error: unknown) {
      next(error);
    }
  }

  public async renameWorkspace(req: Request, res: Response, next: NextFunction): Promise<void> {
    const orgUid = req.params['orgUid'];
    const workspaceId = req.params['workspaceId'];
    const startTime = logger.startOperation(req, 'rename_org_lens_project_workspace', { org_uid: orgUid, workspace_id: workspaceId });

    try {
      assertOrgUid(orgUid, 'rename_org_lens_project_workspace');
      this.assertWorkspaceId(workspaceId, 'rename_org_lens_project_workspace');
      const name = this.readRequiredStringBody(req, 'name', 'rename_org_lens_project_workspace');
      const workspace = await this.service.renameWorkspace(req, orgUid, workspaceId, name.trim());

      logger.success(req, 'rename_org_lens_project_workspace', startTime, {
        org_uid: orgUid,
        workspace_id: workspace.id,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({ workspace });
    } catch (error: unknown) {
      next(error);
    }
  }

  public async deleteWorkspace(req: Request, res: Response, next: NextFunction): Promise<void> {
    const orgUid = req.params['orgUid'];
    const workspaceId = req.params['workspaceId'];
    const startTime = logger.startOperation(req, 'delete_org_lens_project_workspace', { org_uid: orgUid, workspace_id: workspaceId });

    try {
      assertOrgUid(orgUid, 'delete_org_lens_project_workspace');
      this.assertWorkspaceId(workspaceId, 'delete_org_lens_project_workspace');
      await this.service.deleteWorkspace(req, orgUid, workspaceId);

      logger.success(req, 'delete_org_lens_project_workspace', startTime, { org_uid: orgUid, workspace_id: workspaceId });
      res.status(204).send();
    } catch (error: unknown) {
      next(error);
    }
  }

  public async addProjectsToWorkspace(req: Request, res: Response, next: NextFunction): Promise<void> {
    const orgUid = req.params['orgUid'];
    const workspaceId = req.params['workspaceId'];
    const startTime = logger.startOperation(req, 'add_org_lens_workspace_projects', { org_uid: orgUid, workspace_id: workspaceId });

    try {
      assertOrgUid(orgUid, 'add_org_lens_workspace_projects');
      this.assertWorkspaceId(workspaceId, 'add_org_lens_workspace_projects');
      const slugs = this.readStringArrayBody(req, 'slugs', 'add_org_lens_workspace_projects');
      const workspace = await this.service.addProjectsToWorkspace(req, orgUid, workspaceId, slugs);

      logger.success(req, 'add_org_lens_workspace_projects', startTime, {
        org_uid: orgUid,
        workspace_id: workspaceId,
        project_count: workspace.projectSlugs.length,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({ workspace });
    } catch (error: unknown) {
      next(error);
    }
  }

  public async removeProjectFromWorkspace(req: Request, res: Response, next: NextFunction): Promise<void> {
    const orgUid = req.params['orgUid'];
    const workspaceId = req.params['workspaceId'];
    const slug = req.params['slug'];
    const startTime = logger.startOperation(req, 'remove_org_lens_workspace_project', { org_uid: orgUid, workspace_id: workspaceId, project_slug: slug });

    try {
      assertOrgUid(orgUid, 'remove_org_lens_workspace_project');
      this.assertWorkspaceId(workspaceId, 'remove_org_lens_workspace_project');
      if (!slug) {
        throw ServiceValidationError.forField('slug', 'Project slug path parameter is required', { operation: 'remove_org_lens_workspace_project' });
      }
      const workspace = await this.service.removeProjectFromWorkspace(req, orgUid, workspaceId, slug);

      logger.success(req, 'remove_org_lens_workspace_project', startTime, {
        org_uid: orgUid,
        workspace_id: workspaceId,
        project_count: workspace.projectSlugs.length,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({ workspace });
    } catch (error: unknown) {
      next(error);
    }
  }

  /**
   * A family roll-up's projects: each company's own top projects, never a saved workspace, so `slugs` is refused rather
   * than ignored. The all employee view never reaches here, since the roll-up gate serves no company read that way.
   */
  private async getFamilyProjects(req: Request, res: Response, next: NextFunction, rollUpKey: string): Promise<void> {
    const operation = 'get_org_lens_projects';
    try {
      if (req.query['slugs'] !== undefined) {
        throw ServiceValidationError.forField('slugs', "A roll-up lists each company's own projects; slugs need a single company", { operation });
      }
      const scope = await this.familyScope(req, rollUpKey, operation);
      const orgScope = parseOrgScope(req, operation);
      const teamMembers = parseOrgTeamMembers(req, operation);
      const startTime = logger.startOperation(req, operation, {
        org_uid: rollUpKey,
        member_count: scope.members.length,
        org_scope: orgScope,
        team_members: teamMembers,
      });

      const response = await this.service.getFamilyProjects(req, scope, getStringQueryParam(req, 'orgName') ?? '', orgScope, teamMembers);

      logger.success(req, operation, startTime, {
        org_uid: rollUpKey,
        org_scope: orgScope,
        team_members: teamMembers,
        project_count: response.projects.length,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json(response);
    } catch (error: unknown) {
      next(error);
    }
  }

  /** A repeated or empty Company filter is a 400, never a silent widening to the whole family. */
  private async familyScope(req: Request, rollUpKey: string, operation: string): Promise<OrgLensProjectsFamilyScope> {
    const rollUp = await resolveOrgLensRollUp(req, rollUpKey, operation);
    const company = getStrictStringQueryParam(req, ORG_PROJECTS_COMPANY_QUERY_PARAM, operation);
    if (company !== undefined && !rollUp.members.some((member) => member.accountId === company)) {
      throw ServiceValidationError.forField(ORG_PROJECTS_COMPANY_QUERY_PARAM, "company must be one of this roll-up's companies", { operation });
    }
    return this.service.familyScope(rollUp, company);
  }

  private parseSlugList(value: string | undefined): string[] | null {
    if (!value) {
      return null;
    }
    const slugs = [
      ...new Set(
        value
          .split(',')
          .map((slug) => slug.trim().toLowerCase())
          .filter(Boolean)
      ),
    ].sort();
    return slugs.length ? slugs : null;
  }

  private assertWorkspaceId(workspaceId: string | undefined, operation: string): asserts workspaceId is string {
    if (!workspaceId) {
      throw ServiceValidationError.forField('workspaceId', 'Workspace id path parameter is required', { operation });
    }
  }

  private readRequiredStringBody(req: Request, field: string, operation: string): string {
    const value = req.body?.[field];
    if (typeof value !== 'string' || !value.trim()) {
      throw ServiceValidationError.forField(field, `${field} must be a non-empty string`, { operation });
    }
    return value;
  }

  private readStringArrayBody(req: Request, field: string, operation: string): string[] {
    const value = req.body?.[field];
    if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || !item.trim())) {
      throw ServiceValidationError.forField(field, `${field} must be an array of non-empty strings`, { operation });
    }
    return value;
  }

  /**
   * Switches `getWorkspaces` between a pure read and its default-workspace bootstrap + seed writes.
   * Deliberately the caller's own roster (direct or roll-up admin), NOT `resolveOrgLensEdit`: a
   * company-wide writer (`global_org_admin`, #3136) may edit workspaces explicitly, but merely opening
   * Projects on any organization must not write to it. Write endpoints stay guarded by Heimdall.
   */
  private async resolveCanEdit(req: Request, orgUid: string): Promise<boolean> {
    const username = getEffectiveUsername(req);
    if (!username) return false;
    try {
      const grants = await this.roleGrants.getRoleGrants(req, username);
      return OrgRoleGrantsService.hasEditorAccess(grants, orgUid);
    } catch (error) {
      logger.warning(req, 'get_org_lens_project_workspaces', 'Role-grants lookup failed; defaulting canEdit=false', {
        org_uid: orgUid,
        err: error,
      });
      return false;
    }
  }
}
