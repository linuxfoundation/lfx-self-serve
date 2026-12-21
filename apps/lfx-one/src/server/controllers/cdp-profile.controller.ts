// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_PROFILE_ADDRESS_FIELD_STATES_UNAVAILABLE } from '@lfx-one/shared/constants';
import type { OrgAddressesResponse } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';

import { sendCdpRead } from '../helpers/cdp-read.helper';
import { cdpOverviewCompanyOf } from '../middleware/require-cdp-overview.middleware';
import { CdpCompanyService } from '../services/cdp-company.service';
import { logger } from '../services/logger.service';

/**
 * The Company Profile reads of a CDP company: the CDP branch of `GET /api/orgs/uid/:uid` and
 * `GET /api/orgs/uid/:uid/addresses`. Runs behind the CDP profile key resolver, so the caller is LF staff (never a
 * "view as" session) and the company is a listed CDP company. Answers the account profile shapes with per-field states;
 * the CDP company's account fields and addresses are unavailable, never measured empty or zero.
 */
export class CdpProfileController {
  private readonly service = new CdpCompanyService();

  // GET /api/orgs/uid/{CDP id}: the shared Company Profile record, account fields unavailable.
  public async getProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_company_profile';
    const startTime = logger.startOperation(req, operation);
    try {
      const result = await this.service.getProfile(req, cdpOverviewCompanyOf(res).cdpId);
      sendCdpRead(req, res, operation, startTime, result, () => ({}));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/uid/{CDP id}/addresses: both addresses unavailable, never empty measured addresses.
  public async getAddresses(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_company_profile_addresses';
    const startTime = logger.startOperation(req, operation);
    try {
      cdpOverviewCompanyOf(res);
      const response: OrgAddressesResponse = {
        primaryAddress: null,
        billingAddress: null,
        fieldStates: ORG_PROFILE_ADDRESS_FIELD_STATES_UNAVAILABLE,
      };
      sendCdpRead(req, res, operation, startTime, { ok: true, value: response, outcome: 'ok' }, () => ({}));
    } catch (error) {
      next(error);
    }
  }
}
