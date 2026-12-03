// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isCventHost, mergeRegistrationTracking, toSafeHttpsUrl } from '@lfx-one/shared/utils';
import { EventRegistration, RegistrationModeSource, RegistrationResolverInput } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { SetupBackedRegistrationModeSource } from './registration-mode-source.service';

/**
 * Decides, per event, how Register works (#6530 D1-D6): `{ mode, url }`. The UI never decides.
 * native/mixed -> in-app register route; else Cvent registration URL (+ tracking); else a non-Cvent event page ("other"); else none.
 */
export class RegistrationModeResolver {
  public constructor(private readonly source: RegistrationModeSource = new SetupBackedRegistrationModeSource()) {}

  public async resolve(req: Request, input: RegistrationResolverInput, incoming?: URLSearchParams | string | null): Promise<EventRegistration> {
    const status = input.slug ? await this.source.getNativeStatus(req, input.slug) : 'off';
    return this.decide(status, input, incoming);
  }

  /** Resolves a list of events, asking the source once per distinct slug. */
  public async resolveMany(req: Request, inputs: RegistrationResolverInput[]): Promise<EventRegistration[]> {
    const statuses = new Map<string, ReturnType<RegistrationModeSource['getNativeStatus']>>();
    return Promise.all(
      inputs.map(async (input) => {
        if (!input.slug) return this.decide('off', input);
        let pending = statuses.get(input.slug);
        if (!pending) {
          pending = this.source.getNativeStatus(req, input.slug);
          statuses.set(input.slug, pending);
        }
        return this.decide(await pending, input);
      })
    );
  }

  private decide(
    status: 'native' | 'mixed' | 'off' | 'unavailable',
    input: RegistrationResolverInput,
    incoming?: URLSearchParams | string | null
  ): EventRegistration {
    if ((status === 'native' || status === 'mixed') && input.slug) {
      return { mode: status, url: `/events/${input.slug}/register` };
    }

    // 'off' and 'unavailable' both land here: a switch that is on but unresolvable must not strand people (D2).
    const cventUrl = mergeRegistrationTracking(input.registrationUrl, incoming, input.slug);
    if (cventUrl) return { mode: 'cvent', url: cventUrl };

    const eventUrl = toSafeHttpsUrl(input.eventUrl);
    if (eventUrl && !isCventHost(eventUrl.hostname)) return { mode: 'other', url: eventUrl.toString() };

    return { mode: 'none', url: null };
  }
}
