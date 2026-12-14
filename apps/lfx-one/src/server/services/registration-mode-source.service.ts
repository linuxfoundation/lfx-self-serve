// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_REGISTRATION_FLAG } from '@lfx-one/shared/constants';
import { NativeRegistrationStatus, RegistrationModeSource } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { LaunchDarklyServerService } from './launchdarkly-server.service';

/**
 * `RegistrationModeSource` backed by the `event-registration` user flag alone (#7136): LaunchDarkly decides WHO is offered Register in LFX, never
 * WHICH events. A flagged person gets `native` for every event; the register page then asks the event service whether that event is served and
 * shows the "not available yet" fallback when it is not. Anyone else is `off` and keeps the Cvent / event-page link. A flag that cannot be
 * evaluated, or an unset `LFX_V2_EVENT_SERVICE`, is `off` (fail closed).
 */
export class FlagBackedRegistrationModeSource implements RegistrationModeSource {
  public constructor(
    private readonly flags: Pick<LaunchDarklyServerService, 'isFlagEnabled'> = LaunchDarklyServerService.getInstance(),
    private readonly env: NodeJS.ProcessEnv = process.env
  ) {}

  public async getNativeStatus(req: unknown): Promise<NativeRegistrationStatus> {
    // Without the event service the register page could only fail, so nobody is offered it (the person keeps the Cvent link).
    if ((this.env['LFX_V2_EVENT_SERVICE'] ?? '').trim() === '') {
      return 'off';
    }
    return (await this.flags.isFlagEnabled(req as Request, EVENT_REGISTRATION_FLAG, false)) ? 'native' : 'off';
  }
}
