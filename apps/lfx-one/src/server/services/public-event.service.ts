// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_SERVICE_REGISTRATION_SERVICE,
  PUBLIC_EVENT_COLOR_PATTERN,
  PUBLIC_EVENT_IMAGE_FIELDS,
  PUBLIC_EVENT_IMAGE_HOST,
  PUBLIC_EVENT_SLUG_MAX_LENGTH,
  PUBLIC_EVENT_SLUG_PATTERN,
  PUBLIC_EVENT_TEXT_FIELDS,
  PUBLIC_EVENT_URL_FIELDS,
} from '@lfx-one/shared/constants';
import { PublicEvent, PublicEventHost } from '@lfx-one/shared/interfaces';
import { toSafeHttpsUrl } from '@lfx-one/shared/utils/event-registration-link.utils';
import { Request } from 'express';

import { resolveEventTimeZone } from '../utils/wallet-pass-time.util';
import { MicroserviceProxyService } from './microservice-proxy.service';

/** Reads an open event's public content from lfx-v2-event-service (#7936). */
export class PublicEventService {
  public constructor(private readonly proxy: Pick<MicroserviceProxyService, 'proxyRequest'> = new MicroserviceProxyService()) {}

  /** Null when the event service does not serve the slug, or does not have the endpoint yet. */
  public async getPublicEvent(req: Request, slug: string, timeoutMs?: number): Promise<PublicEvent | null> {
    try {
      // No bearer token: this is a read with no user context, whoever is asking.
      const body = await this.proxy.proxyRequest<unknown>(
        req,
        EVENT_SERVICE_REGISTRATION_SERVICE,
        `/events/${encodeURIComponent(slug)}/public`,
        'GET',
        undefined,
        undefined,
        undefined,
        { bearerToken: '', ...(timeoutMs ? { timeoutMs } : {}) }
      );
      return toPublicEvent(slug, body);
    } catch (error) {
      if ((error as { statusCode?: unknown } | null)?.statusCode === 404) {
        return null;
      }
      throw error;
    }
  }
}

/** Copies the contract's fields only, so nothing the upstream adds reaches an anonymous visitor unreviewed. Null without a name. */
export function toPublicEvent(slug: string, body: unknown): PublicEvent | null {
  const source = (body ?? {}) as Record<string, unknown>;
  const name = text(source['name']);
  if (!name) return null;
  const event: PublicEvent = { slug, name };
  for (const field of PUBLIC_EVENT_TEXT_FIELDS) {
    const value = text(source[field]);
    if (value) event[field] = value;
  }
  // Cvent may name the zone in words, which the page's dates would read as UTC.
  const timezone = resolveEventTimeZone(event.timezone);
  if (timezone) event.timezone = timezone;
  else delete event.timezone;
  for (const field of PUBLIC_EVENT_URL_FIELDS) {
    const value = httpsUrl(source[field]);
    if (value) event[field] = value;
  }
  for (const field of PUBLIC_EVENT_IMAGE_FIELDS) {
    const value = websiteImageUrl(source[field]);
    if (value) event[field] = value;
  }
  const color = text(source['menu_color']);
  if (PUBLIC_EVENT_COLOR_PATTERN.test(color)) event.menu_color = color;
  const preferred = text(source['preferred_slug']);
  if (preferred.length <= PUBLIC_EVENT_SLUG_MAX_LENGTH && PUBLIC_EVENT_SLUG_PATTERN.test(preferred)) event.preferred_slug = preferred;
  const price = source['price_from'];
  if (typeof price === 'number' && Number.isFinite(price) && price >= 0) event.price_from = price;
  const host = toHost(source['host']);
  if (host) event.host = host;
  return event;
}

function toHost(value: unknown): PublicEventHost | null {
  const source = (value ?? {}) as Record<string, unknown>;
  const name = text(source['name']);
  if (!name) return null;
  const logo = httpsUrl(source['logo_url']);
  const parent = text(source['parent']);
  return { name, ...(logo ? { logo_url: logo } : {}), ...(parent ? { parent } : {}) };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function httpsUrl(value: unknown): string {
  return typeof value === 'string' ? (toSafeHttpsUrl(value)?.toString() ?? '') : '';
}

/** The page and link previews load these, so only the events website's own https addresses pass. */
function websiteImageUrl(value: unknown): string {
  const url = typeof value === 'string' ? toSafeHttpsUrl(value) : null;
  return url && url.host === PUBLIC_EVENT_IMAGE_HOST && !url.username && !url.password ? url.toString() : '';
}
