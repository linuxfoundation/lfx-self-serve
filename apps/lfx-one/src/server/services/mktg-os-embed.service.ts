// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MKTG_OS_AGENTS_ENABLED_FLAG,
  MKTG_OS_EMBED_NAME_MAX_LENGTH,
  MKTG_OS_EMBED_SIGN_OUT_PATH,
  MKTG_OS_EMBED_SIGN_OUT_MAX_BODY_BYTES,
  MKTG_OS_EMBED_SIGN_OUT_REQUEST_MS,
} from '@lfx-one/shared/constants';
import type { MktgOsEmbedMembershipAnswer, MktgOsEmbedOrg, MktgOsEmbedPerson, MktgOsEmbedTicketResponse } from '@lfx-one/shared/interfaces';
import {
  normalizeMktgOsEmbedLegacySub,
  normalizeMktgOsEmbedUsername,
  normalizeMktgOsPlatformEmail,
  resolveMktgOsEmbedOrigin,
  truncateMktgOsEmbedName,
} from '@lfx-one/shared/utils';
import type { Request } from 'express';

import {
  canSignMktgOsEmbedTickets,
  configuredMktgOsEmbedInstances,
  logUnsignedMktgOsEmbedTicket,
  signMktgOsEmbedTicket,
} from '../helpers/mktg-os-embed-ticket.helper';
import { postMktgOsInstanceTicket } from '../helpers/mktg-os-instance-call.helper';
import { getEffectiveName, getEffectiveUsername, getRawEffectiveEmail, getRealUsername, isImpersonating } from '../utils/auth-helper';
import { LaunchDarklyServerService } from './launchdarkly-server.service';
import { logger } from './logger.service';
import { MktgOsEmbedCheckAccessProvider } from './mktg-os-embed-check-access.provider';
import { ProjectService } from './project.service';

export class MktgOsEmbedService {
  private readonly provider = new MktgOsEmbedCheckAccessProvider();
  private readonly projects = new ProjectService();

  public hasInstances(): boolean {
    return Object.keys(configuredMktgOsEmbedInstances()).length > 0;
  }

  /** Only explicit project mappings, verified against the caller's LFX project access. Never infer a tenant from a parent or the request origin. */
  public async resolveOrg(req: Request, project: string): Promise<MktgOsEmbedOrg | null> {
    const slug = project.toLowerCase();
    const origin = resolveMktgOsEmbedOrigin(configuredMktgOsEmbedInstances(), slug);
    if (!origin || !(await LaunchDarklyServerService.getInstance().isFlagEnabled(req, MKTG_OS_AGENTS_ENABLED_FLAG, false))) return null;
    try {
      const resolved = await this.projects.getProjectBySlug(req, slug);
      if (!resolved?.slug || resolved.slug.toLowerCase() !== slug) return null;
      return { slug, origin };
    } catch (error) {
      logger.debug(req, 'mktg_os_embed_resolve_org', 'LFX project lookup failed; treating project as unserved', {
        project: slug,
        err: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  public async membership(req: Request, org: MktgOsEmbedOrg, person: MktgOsEmbedPerson, project: string): Promise<MktgOsEmbedMembershipAnswer> {
    return this.provider.membership(req, { org, person, project });
  }

  public person(req: Request): MktgOsEmbedPerson | null {
    if (isImpersonating(req)) {
      return null;
    }

    const rawUsername = getEffectiveUsername(req);
    const username = normalizeMktgOsEmbedUsername(rawUsername);
    const legacySub = sessionSubject(req);
    if (!username || !legacySub) {
      // A session with no LFID username (an unlinked social sign-in) is ordinary, so DEBUG; one the
      // instances would refuse is a data problem, so WARN. Neither logs the values.
      const detail = { has_username: !!rawUsername, username_accepted: !!username, has_legacy_sub: !!legacySub };
      if (rawUsername && !username) {
        logger.warning(req, 'mktg_os_embed_person', 'The session has an LFID username no instance accepts; no access', detail);
      } else {
        logger.debug(req, 'mktg_os_embed_person', 'The session names nobody an instance can know; no access', detail);
      }
      return null;
    }

    const name = truncateMktgOsEmbedName(getEffectiveName(req), MKTG_OS_EMBED_NAME_MAX_LENGTH) || username;
    // Fold ASCII only inside Marketing OS (without changing shared auth-helper for other features);
    // a non-ASCII address is dropped here so Unicode toLowerCase() never folds a look-alike.
    const email = normalizeMktgOsPlatformEmail(getRawEffectiveEmail(req));
    return { username, legacySub, email, name };
  }

  public async mintTicket(req: Request, person: MktgOsEmbedPerson, org: MktgOsEmbedOrg, projectSlug: string): Promise<MktgOsEmbedTicketResponse | null> {
    const signed = signMktgOsEmbedTicket('sign-in', org.origin, {
      sub: person.username,
      legacy_sub: person.legacySub,
      email: person.email ?? undefined,
      name: person.name,
      org: org.slug,
      project: projectSlug,
    });
    if (!signed.ok) {
      logUnsignedMktgOsEmbedTicket(req, 'mktg_os_embed_mint_ticket', 'Cannot sign an embed ticket', signed.reason, { org: org.slug });
      return null;
    }

    return { ticket: signed.ticket, expiresAt: new Date(signed.exp * 1000).toISOString(), audience: signed.audience };
  }

  public async signOutEverywhere(req: Request): Promise<{ instances: number; reached: number }> {
    const username = normalizeMktgOsEmbedUsername(getRealUsername(req));
    const legacySub = sessionSubject(req);
    const origins = [...new Set(Object.values(configuredMktgOsEmbedInstances()))];
    if (!canSignMktgOsEmbedTickets() || !username || !legacySub || origins.length === 0) {
      return { instances: origins.length, reached: 0 };
    }

    const answers = await Promise.all(
      origins.map(async (origin) => {
        const signed = signMktgOsEmbedTicket('sign-out', origin, { sub: username, legacy_sub: legacySub });
        if (!signed.ok) {
          logUnsignedMktgOsEmbedTicket(req, 'mktg_os_embed_sign_out', 'Cannot sign a sign-out ticket', signed.reason, { origin });
          return false;
        }

        const result = await postMktgOsInstanceTicket(`${origin}${MKTG_OS_EMBED_SIGN_OUT_PATH}`, signed.ticket, {
          timeoutMs: MKTG_OS_EMBED_SIGN_OUT_REQUEST_MS,
          maxBytes: MKTG_OS_EMBED_SIGN_OUT_MAX_BODY_BYTES,
        });
        if (result.outcome === 'timeout' || result.outcome === 'network') {
          logger.warning(req, 'mktg_os_embed_sign_out', 'Could not reach an embedded app instance to sign out', {
            origin,
            outcome: result.outcome,
            err: result.error,
          });
          return false;
        }

        const signedOut = result.outcome === 'answered' && result.status >= 200 && result.status < 300;
        if (!signedOut) {
          logger.warning(req, 'mktg_os_embed_sign_out', 'An embedded app instance refused the sign-out', {
            origin,
            status: result.status,
            outcome: result.outcome,
          });
        }
        return signedOut;
      })
    );

    return { instances: origins.length, reached: answers.filter(Boolean).length };
  }
}

function sessionSubject(req: Request): string | null {
  return normalizeMktgOsEmbedLegacySub(req.oidc?.user?.['sub']);
}
