// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_REGISTER_DISCOUNT_CODE_PARAM,
  EVENT_SERVICE_MY_COMPANY_CODES_PATH,
  EVENT_SERVICE_REGISTRATION_SERVICE,
  EVENT_WORKSPACE_EVENT_ID_PATTERN,
  SHARE_KIT_SLUG_PATTERN,
} from '@lfx-one/shared/constants';
import type { EventServiceMyCompanyCodeList, MyCompanyCode } from '@lfx-one/shared/interfaces';
import { registerPageSlug } from '@lfx-one/shared/utils/credential-redaction.utils';
import type { Request } from 'express';

import { MicroserviceError } from '../errors';
import { MicroserviceProxyService } from './microservice-proxy.service';

/**
 * Company codes shared with the signed-in person (#7814), from lfx-v2-event-service `GET /me/company-codes`, which
 * matches them to the caller's verified addresses. Each answer's register URL carries the code, so no body is logged.
 */
export class MyCompanyCodesService {
  public constructor(private readonly proxy: Pick<MicroserviceProxyService, 'proxyRequest'> = new MicroserviceProxyService()) {}

  public async list(req: Request): Promise<MyCompanyCode[]> {
    let answer: EventServiceMyCompanyCodeList | undefined;
    try {
      answer = await this.proxy.proxyRequest<EventServiceMyCompanyCodeList>(
        req,
        EVENT_SERVICE_REGISTRATION_SERVICE,
        EVENT_SERVICE_MY_COMPANY_CODES_PATH,
        'GET'
      );
    } catch (error) {
      // The route is not released yet.
      if (error instanceof MicroserviceError && error.statusCode === 404) return [];
      throw error;
    }
    return (answer?.codes ?? []).flatMap((code) => {
      const registerPath = this.registerPath(code.register_url);
      if (!registerPath) return [];
      return [
        {
          eventUid: code.event_uid,
          eventName: code.event_name,
          ...(code.start ? { startDate: code.start } : {}),
          ...(code.end ? { endDate: code.end } : {}),
          companyName: code.company_name,
          discount: { method: code.discount.method, value: code.discount.value, currency: code.discount.currency },
          expiresOn: code.expires_at,
          registerPath,
        },
      ];
    });
  }

  /** Only this app's register page, rebuilt from its parts, so the answer can't send the browser anywhere else. */
  private registerPath(url: string | undefined): string | null {
    if (!url || !URL.canParse(url, 'https://lfx.invalid')) return null;
    const parsed = new URL(url, 'https://lfx.invalid');
    const slug = registerPageSlug(parsed.pathname);
    const code = parsed.searchParams.get(EVENT_REGISTER_DISCOUNT_CODE_PARAM);
    if (!slug || !(SHARE_KIT_SLUG_PATTERN.test(slug) || EVENT_WORKSPACE_EVENT_ID_PATTERN.test(slug)) || !code) return null;
    return `/events/${slug}/register?${EVENT_REGISTER_DISCOUNT_CODE_PARAM}=${encodeURIComponent(code)}`;
  }
}
