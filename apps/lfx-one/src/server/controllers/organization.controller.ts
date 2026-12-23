// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_SEARCH_CDP_PARTIAL_PARAM, ORG_SEARCH_CDP_PARTIAL_RATE_LIMITED_LOCALS_KEY } from '@lfx-one/shared/constants';
import { NextFunction, Request, Response } from 'express';

import { ServiceValidationError } from '../errors';
import { getStrictStringQueryParam } from '../helpers/strict-query-param.helper';
import { CdpService } from '../services/cdp.service';
import { OrganizationService } from '../services/organization.service';
import { logger } from '../services/logger.service';

/**
 * Controller for handling organization HTTP requests
 */
export class OrganizationController {
  private organizationService: OrganizationService = new OrganizationService();
  private cdpService: CdpService = new CdpService();

  /**
   * GET /organizations/search
   * `cdp_partial=true` (the work-history dialogs only) adds CDP companies matched on part of their name; absent, the
   * answer is unchanged. Any other value is a 400. Over the per-user budget (`orgSearchCdpPartialRateLimiter`) the
   * opt-in is dropped and the answer is the one an absent flag gets.
   */
  public async searchOrganizations(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { query } = req.query;
    const startTime = logger.startOperation(req, 'search_organizations', {
      has_query: !!query,
      cdp_partial: req.query[ORG_SEARCH_CDP_PARTIAL_PARAM] === 'true',
    });

    try {
      // Check if the search query is provided and is a string
      if (!query || typeof query !== 'string') {
        // Create a validation error - error handler will log
        const validationError = ServiceValidationError.forField('query', 'Search query is required and must be a string', {
          operation: 'search_organizations',
          service: 'organization_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const trimmedQuery = query.trim();
      if (trimmedQuery.length < 2 || trimmedQuery.length > 200) {
        const validationError = ServiceValidationError.forField('query', 'Search query must be between 2 and 200 characters', {
          operation: 'search_organizations',
          service: 'organization_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      // Opt-in flag: only the exact value `true` enables it; a repeated param or any other value is a 400.
      const cdpPartial = getStrictStringQueryParam(req, ORG_SEARCH_CDP_PARTIAL_PARAM, 'search_organizations');
      if (cdpPartial !== undefined && cdpPartial !== 'true') {
        const validationError = ServiceValidationError.forField(ORG_SEARCH_CDP_PARTIAL_PARAM, `${ORG_SEARCH_CDP_PARTIAL_PARAM} must be "true" when provided`, {
          operation: 'search_organizations',
          service: 'organization_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }
      const cdpPartialRateLimited = cdpPartial === 'true' && res.locals?.[ORG_SEARCH_CDP_PARTIAL_RATE_LIMITED_LOCALS_KEY] === true;
      const includeCdpPartial = cdpPartial === 'true' && !cdpPartialRateLimited;

      // Search for organizations
      const suggestions = await this.organizationService.searchOrganizationsWithCdp(req, trimmedQuery, { includeCdpPartial });

      // Log the success
      logger.success(req, 'search_organizations', startTime, {
        result_count: suggestions.length,
        cdp_partial: includeCdpPartial,
        cdp_partial_rate_limited: cdpPartialRateLimited,
      });

      // Send the results to the client
      res.json({ suggestions });
    } catch (error) {
      // Error handler will log - just propagate
      next(error);
    }
  }

  /**
   * POST /organizations/resolve
   * Find or create an organization in CDP by name and domain
   */
  public async resolveOrganization(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { name, domain, logo } = req.body;
    const startTime = logger.startOperation(req, 'resolve_organization', {
      has_name: !!name,
      has_domain: !!domain,
      has_logo: !!logo,
    });

    try {
      if (!name || typeof name !== 'string') {
        const validationError = ServiceValidationError.forField('name', 'Company name is required and must be a string', {
          operation: 'resolve_organization',
          service: 'organization_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      if (!domain || typeof domain !== 'string') {
        const validationError = ServiceValidationError.forField('domain', 'Company domain is required and must be a string', {
          operation: 'resolve_organization',
          service: 'organization_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      if (logo !== undefined && (typeof logo !== 'string' || !logo.startsWith('https://'))) {
        const validationError = ServiceValidationError.forField('logo', 'Company logo must be an https URL', {
          operation: 'resolve_organization',
          service: 'organization_controller',
          path: req.path,
        });

        next(validationError);
        return;
      }

      const org = await this.cdpService.resolveOrganization(req, name, domain || '', logo);

      logger.success(req, 'resolve_organization', startTime, {
        organization_name: org.name,
      });

      // Return the raw CDP org ID so work-experience consumers can store it.
      // Committee-service consumers must NOT forward this as organization.id —
      // buildCommitteeOrganizationPayload strips it to null at the payload layer.
      res.json({ id: org.id, name: org.name, logo: org.logo });
    } catch (error) {
      next(error);
    }
  }
}
