// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { REGISTRATION_RESOLVE_TIMEOUT_MS } from '@lfx-one/shared/constants';
import { extractLinkCodeFromUrl, isCventHost, mergeRegistrationTracking, toSafeHttpsUrl } from '@lfx-one/shared/utils';
import { EventRegistration, NativeRegistrationStatus, RegistrationAnswer, RegistrationModeSource, RegistrationResolverInput } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { FlagBackedRegistrationModeSource } from './registration-mode-source.service';

/** Each event's own deadline, inside the whole-list cap (`REGISTRATION_RESOLVE_TIMEOUT_MS`, the outer safety net): a slow event falls back alone. */
const PER_EVENT_DEADLINE_MS = Math.floor(REGISTRATION_RESOLVE_TIMEOUT_MS * 0.75);

/** The `link_code` the source asks the event service about for this row (same derivation as `FlagBackedRegistrationModeSource`). */
function linkCodeOf(input: RegistrationResolverInput): string | null {
  return extractLinkCodeFromUrl(input.registrationUrl) ?? extractLinkCodeFromUrl(input.eventUrl);
}

/**
 * Decides, per event, how Register works (#6530 D1-D6): `{ mode, url }`. The UI never decides.
 * native/mixed -> in-app register route; else Cvent registration URL (+ tracking); else a non-Cvent event page ("other"); else none.
 */
export class RegistrationModeResolver {
  public constructor(private readonly source: RegistrationModeSource = new FlagBackedRegistrationModeSource()) {}

  /** The native check alone, for callers that decide whether to look anything else up. */
  public async getNativeStatus(req: Request, slug: string): Promise<NativeRegistrationStatus> {
    return this.source.getNativeStatus(req, slug);
  }

  /** `knownStatus` skips asking the source again when the caller already has the answer for `input.slug`. */
  public async resolve(
    req: Request,
    input: RegistrationResolverInput,
    incoming?: URLSearchParams | string | null,
    knownStatus?: NativeRegistrationStatus
  ): Promise<EventRegistration> {
    const status = knownStatus ?? (input.slug ? await this.source.getNativeStatus(req, input.slug) : 'off');
    return this.decide(status, input, incoming);
  }

  /**
   * Resolves a list of events, asking the source once per distinct slug. Each event has its own deadline (a slow one falls back to the legacy URL alone); the whole list
   * still rejects after `REGISTRATION_RESOLVE_TIMEOUT_MS` as an outer safety net, and callers then fall back to the legacy registration URL.
   */
  public async resolveMany(req: Request, inputs: RegistrationResolverInput[]): Promise<EventRegistration[]> {
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('registration resolution timed out')), REGISTRATION_RESOLVE_TIMEOUT_MS);
    });
    try {
      return await Promise.race([this.resolveAll(req, inputs), deadline]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async resolveAll(req: Request, inputs: RegistrationResolverInput[]): Promise<EventRegistration[]> {
    // One answer per distinct event (#7288): slug plus the link code the source reads from the row, because two rows can share a slug and name
    // different events through their registration links. Each answer has its own deadline, so one slow event falls back alone.
    const answers = new Map<string, Promise<RegistrationAnswer>>();
    return Promise.all(
      inputs.map(async (input) => {
        if (!input.slug) return this.decide('off', input);
        const key = `${input.slug}\u0000${linkCodeOf(input) ?? ''}`;
        let pending = answers.get(key);
        if (!pending) {
          pending = this.answerWithin(req, input);
          answers.set(key, pending);
        }
        const { status, cventRegistrationUrl } = await pending;
        return this.decide(status, input, undefined, cventRegistrationUrl);
      })
    );
  }

  /** The source's answer, or `off` (the legacy link) when it takes longer than the per-event deadline or fails. Never rejects. */
  private async answerWithin(req: Request, input: RegistrationResolverInput): Promise<RegistrationAnswer> {
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<RegistrationAnswer>((resolve) => {
      timer = setTimeout(() => resolve({ status: 'off' }), PER_EVENT_DEADLINE_MS);
    });
    try {
      return await Promise.race([this.answer(req, input).catch((): RegistrationAnswer => ({ status: 'off' })), deadline]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async answer(req: Request, input: RegistrationResolverInput): Promise<RegistrationAnswer> {
    if (this.source.getRegistrationAnswer) {
      return this.source.getRegistrationAnswer(req, input);
    }
    return { status: await this.source.getNativeStatus(req, input.slug as string) };
  }

  private decide(
    status: 'native' | 'mixed' | 'off' | 'unavailable',
    input: RegistrationResolverInput,
    incoming?: URLSearchParams | string | null,
    serviceRegistrationUrl?: string
  ): EventRegistration {
    if ((status === 'native' || status === 'mixed') && input.slug) {
      return { mode: status, url: `/events/${input.slug}/register` };
    }

    // 'off' and 'unavailable' both land here: a switch that is on but unresolvable must not strand people (D2).
    const cventUrl = mergeRegistrationTracking(serviceRegistrationUrl ?? input.registrationUrl, incoming, input.slug);
    if (cventUrl) return { mode: 'cvent', url: cventUrl };

    const eventUrl = toSafeHttpsUrl(input.eventUrl);
    if (eventUrl && !isCventHost(eventUrl.hostname)) {
      // Only what the visitor arrived with is carried over (D4); no LFX defaults are invented for a host we do not own.
      return { mode: 'other', url: mergeRegistrationTracking(eventUrl.toString(), incoming, null, false) ?? eventUrl.toString() };
    }

    return { mode: 'none', url: null };
  }
}

let sharedResolver: RegistrationModeResolver | undefined;

/** One process-wide resolver, so the Cvent token, read cache and rate limiter behind it are shared by every caller. */
export function getRegistrationModeResolver(): RegistrationModeResolver {
  sharedResolver ??= new RegistrationModeResolver();
  return sharedResolver;
}
