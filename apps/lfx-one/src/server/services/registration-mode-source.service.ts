// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NativeRegistrationStatus, RegistrationModeSource, RegistrationSetupResult } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { RegistrationSetupService } from './registration-setup.service';

/** The one thing the source needs from setup; lets tests (and a future events service) stand in. */
export interface RegistrationSetupReader {
  getSetup(req: Request, slug: string): Promise<RegistrationSetupResult>;
}

/**
 * `RegistrationModeSource` backed by the merged `RegistrationSetupService` (#6563): switch on + config entry + setup resolves.
 * Read-only; never writes to Cvent. Replace this class to move the native check to a separate events service.
 */
export class SetupBackedRegistrationModeSource implements RegistrationModeSource {
  public constructor(private readonly setup: RegistrationSetupReader = new RegistrationSetupService()) {}

  public async getNativeStatus(req: unknown, slug: string): Promise<NativeRegistrationStatus> {
    const result = await this.setup.getSetup(req as Request, slug);
    if (result.status === 'disabled') return 'off';
    if (result.status === 'unavailable') return 'unavailable';
    // A ticket whose price is not exactly zero (including an unreadable, null price) sends the event to the Cvent link.
    return result.setup.tickets.some((ticket) => !ticket.isFree) ? 'mixed' : 'native';
  }
}
