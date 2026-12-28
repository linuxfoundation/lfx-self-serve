// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MKTG_OS_EMBED_CHECK_ACCESS_MAX_BODY_BYTES, MKTG_OS_EMBED_CHECK_ACCESS_PATH, MKTG_OS_EMBED_CHECK_ACCESS_REQUEST_MS } from '@lfx-one/shared/constants';
import type { MktgOsEmbedMembershipAnswer, MktgOsEmbedMembershipQuery } from '@lfx-one/shared/interfaces';
import { parseMktgOsEmbedMembershipStatus, resolveMktgOsEmbedOrigin } from '@lfx-one/shared/utils';
import { Request } from 'express';

import { configuredMktgOsEmbedInstances, logUnsignedMktgOsEmbedTicket, signMktgOsEmbedTicket } from '../helpers/mktg-os-embed-ticket.helper';
import { postMktgOsInstanceTicket } from '../helpers/mktg-os-instance-call.helper';
import { logger } from './logger.service';

/**
 * Membership as the foundation's own instance knows it: `POST <instance>/api/auth/embed/check-access`
 * with a version 2 ticket of its own (`use: "check-access"`), server to server.
 *
 * The instance holds the people and their roles, so it is the only one that can say. It answers
 * `active`, `none` or `removed` (its contract: `lfx-mkt-osv2` M4, section 3.1) and nothing else.
 *
 * Fails closed: no signing key, an instance that is down, slow (past
 * `MKTG_OS_EMBED_CHECK_ACCESS_REQUEST_MS`), redirects, refuses the ticket, answers any status but
 * 200, any body but the contract's, or more than `MKTG_OS_EMBED_CHECK_ACCESS_MAX_BODY_BYTES` of body
 * (which is cancelled, not read) are all `unavailable`, logged at WARN with the status or the
 * refusal code and never the person. Nothing about which reaches the browser.
 *
 * The call only ever goes to the origin `MKTG_OS_EMBED_INSTANCES` lists for the org: never to one
 * from the request, and never on to wherever an instance redirects.
 */
export class MktgOsEmbedCheckAccessProvider {
  public async membership(req: Request, { org, person, project }: MktgOsEmbedMembershipQuery): Promise<MktgOsEmbedMembershipAnswer> {
    const operation = 'mktg_os_embed_check_access';
    // The org came from `resolveOrg`, which reads the same setting; checked again here so this call
    // can never be pointed anywhere else.
    if (!org.origin || resolveMktgOsEmbedOrigin(configuredMktgOsEmbedInstances(), org.slug) !== org.origin) {
      logger.warning(req, operation, 'Not a configured instance; no access', { org: org.slug });
      return 'unavailable';
    }

    const signed = signMktgOsEmbedTicket('check-access', org.origin, {
      sub: person.username,
      legacy_sub: person.legacySub,
      email: person.email ?? undefined,
      org: org.slug,
      project,
    });
    if (!signed.ok) {
      logUnsignedMktgOsEmbedTicket(req, operation, 'Cannot sign a check-access ticket; no access', signed.reason, { org: org.slug });
      return 'unavailable';
    }

    const result = await postMktgOsInstanceTicket(`${org.origin}${MKTG_OS_EMBED_CHECK_ACCESS_PATH}`, signed.ticket, {
      timeoutMs: MKTG_OS_EMBED_CHECK_ACCESS_REQUEST_MS,
      maxBytes: MKTG_OS_EMBED_CHECK_ACCESS_MAX_BODY_BYTES,
    });

    if (result.outcome === 'timeout' || result.outcome === 'network') {
      logger.warning(req, operation, 'Could not reach the instance for check-access; no access', { org: org.slug, outcome: result.outcome, err: result.error });
      return 'unavailable';
    }

    if (result.outcome !== 'answered') {
      logger.warning(req, operation, 'The instance answered check-access with more than the largest answer; no access', {
        org: org.slug,
        status: result.status,
        max_bytes: MKTG_OS_EMBED_CHECK_ACCESS_MAX_BODY_BYTES,
      });
      return 'unavailable';
    }

    if (result.status !== 200) {
      logger.warning(req, operation, 'The instance refused the check-access call; no access', {
        org: org.slug,
        status: result.status,
      });
      return 'unavailable';
    }

    const status = parseMktgOsEmbedMembershipStatus(result.body);
    if (!status) {
      logger.warning(req, operation, 'The instance answered check-access with something other than a status; no access', { org: org.slug });
      return 'unavailable';
    }

    logger.debug(req, operation, 'The instance answered check-access', { org: org.slug, status });
    return status;
  }
}
