// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NativeRegistrationStatus, RegistrationModeSource, RegistrationSetupReader } from '@lfx-one/shared/interfaces';
import { RegistrationSetupService } from './registration-setup.service';

/**
 * `RegistrationModeSource` backed by the merged `RegistrationSetupService` (#6563): switch on + config entry + setup resolves.
 * Read-only; never writes to Cvent. Replace this class to move the native check to a separate events service.
 */
export class SetupBackedRegistrationModeSource implements RegistrationModeSource {
  public constructor(private readonly setup: RegistrationSetupReader = new RegistrationSetupService()) {}

  public async getNativeStatus(req: unknown, slug: string): Promise<NativeRegistrationStatus> {
    const result = await this.setup.getSetup(req, slug);
    if (result.status === 'disabled') return 'off';
    if (result.status === 'unavailable') return 'unavailable';
    // `mixed` = native config with at least one ticket whose price is not exactly zero (an unreadable, null price counts as priced). Native
    // completes the $0 tickets; the register page (#6531) hands priced tickets off to the Cvent link.
    return result.setup.tickets.some((ticket) => !ticket.isFree) ? 'mixed' : 'native';
  }
}
