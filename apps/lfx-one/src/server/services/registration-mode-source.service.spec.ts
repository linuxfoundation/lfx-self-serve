// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';

const EVENT_REGISTRATION_FLAG = 'event-registration';

vi.mock('@lfx-one/shared/constants', () => ({ EVENT_REGISTRATION_FLAG: 'event-registration', REGISTRATION_RESOLVE_TIMEOUT_MS: 2000 }));
vi.mock('@lfx-one/shared/utils', async () => vi.importActual('../../../../../packages/shared/src/utils/event-registration-link.utils'));
vi.mock('./launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled: async () => false }) } }));

import { RegistrationModeResolver } from './registration-mode-resolver.service';
import { FlagBackedRegistrationModeSource } from './registration-mode-source.service';

const make = (enabled: boolean) => {
  const isFlagEnabled = vi.fn<(req: Request, flag: string, fallback?: boolean) => Promise<boolean>>(async () => enabled);
  return { source: new FlagBackedRegistrationModeSource({ isFlagEnabled }, { LFX_V2_EVENT_SERVICE: 'https://event-service.example' }), isFlagEnabled };
};

const EVENTS = [
  { slug: 'any-event-2027', eventUrl: 'https://events.example.org/any-event-2027/', registrationUrl: 'https://cvent.me/a' },
  { slug: 'another-event', eventUrl: 'https://events.example.org/another-event/', registrationUrl: null },
];

describe('FlagBackedRegistrationModeSource', () => {
  it('is native for a flagged person and reads only the user flag, never per-event data', async () => {
    const { source, isFlagEnabled } = make(true);
    expect(await source.getNativeStatus({} as Request)).toBe('native');
    expect(isFlagEnabled).toHaveBeenCalledWith(expect.anything(), EVENT_REGISTRATION_FLAG, false);
  });

  it('is off for a flagged person when the event service is not configured, so the page is never offered a call that can only fail', async () => {
    const isFlagEnabled = vi.fn<(req: Request, flag: string, fallback?: boolean) => Promise<boolean>>(async () => true);
    expect(await new FlagBackedRegistrationModeSource({ isFlagEnabled }, {}).getNativeStatus({} as Request)).toBe('off');
    expect(await new FlagBackedRegistrationModeSource({ isFlagEnabled }, { LFX_V2_EVENT_SERVICE: '  ' }).getNativeStatus({} as Request)).toBe('off');
  });

  it('is off for a person without the flag', async () => {
    expect(await make(false).source.getNativeStatus({} as Request)).toBe('off');
  });

  it('flagged: Register in LFX for every event in a list, whatever the event', async () => {
    const resolved = await new RegistrationModeResolver(make(true).source).resolveMany({} as Request, EVENTS);
    expect(resolved).toEqual([
      { mode: 'native', url: '/events/any-event-2027/register' },
      { mode: 'native', url: '/events/another-event/register' },
    ]);
  });

  it('not flagged: the Cvent link, or the event page when there is none', async () => {
    const resolved = await new RegistrationModeResolver(make(false).source).resolveMany({} as Request, EVENTS);
    expect(resolved.map((r) => r.mode)).toEqual(['cvent', 'other']);
  });
});
