// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';

const EVENT_REGISTRATION_FLAG = 'event-registration';

vi.mock('@lfx-one/shared/constants', () => ({
  EVENT_REGISTRATION_FLAG: 'event-registration',
  REGISTRATION_RESOLVE_TIMEOUT_MS: 2000,
  REGISTRATION_RESOLVE_PER_EVENT_TIMEOUT_MS: 1500,
  EVENT_SERVICE_REGISTRATION_SERVICE: 'LFX_V2_EVENT_SERVICE',
  EVENT_REGISTRATION_SETTINGS_CACHE_TTL_MS: 5 * 60 * 1000,
  EVENT_REGISTRATION_SETTINGS_CACHE_MAX_ENTRIES: 1000,
  EVENT_REGISTRATION_MODE_OPERATION: 'event_registration_mode_check',
}));
vi.mock('./logger.service', () => ({ logger: { info: vi.fn(), warning: vi.fn() } }));
vi.mock('@lfx-one/shared/utils', async () => vi.importActual('../../../../../packages/shared/src/utils/event-registration-link.utils'));
vi.mock('./launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled: async () => false }) } }));

import { RegistrationModeResolver } from './registration-mode-resolver.service';
import { FlagBackedRegistrationModeSource } from './registration-mode-source.service';

const STUBS = { proxy: { proxyRequest: vi.fn() } as never, resolver: { resolveFromService: vi.fn() } as never };
type Answer = { kind: 'found'; eventUid: string } | { kind: 'not_served'; registrationUrl?: string } | { kind: 'not_found' } | null;
const upstream = (statusCode: number) => Object.assign(new Error('upstream'), { statusCode });

const make = (enabled: boolean, answer: Answer = { kind: 'found', eventUid: 'uid-1' }, settings: unknown = { native_registration: true }) => {
  const isFlagEnabled = vi.fn<(req: Request, flag: string, fallback?: boolean) => Promise<boolean>>(async () => enabled);
  const resolveFromService = vi.fn<(req: unknown, slug: string, linkCode?: string | null) => Promise<Answer>>(async () => answer);
  const proxyRequest = vi.fn<(req: unknown, service: string, path: string, method: string) => Promise<unknown>>(async () => {
    if (settings instanceof Error) throw settings;
    return settings;
  });
  let clock = 0;
  const source = new FlagBackedRegistrationModeSource(
    { isFlagEnabled },
    { LFX_V2_EVENT_SERVICE: 'https://event-service.example' },
    { proxyRequest } as never,
    { resolveFromService } as never,
    () => clock
  );
  return { source, isFlagEnabled, resolveFromService, proxyRequest, advance: (ms: number) => (clock += ms) };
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
    expect(await new FlagBackedRegistrationModeSource({ isFlagEnabled }, {}, STUBS.proxy, STUBS.resolver).getNativeStatus({} as Request)).toBe('off');
    expect(
      await new FlagBackedRegistrationModeSource({ isFlagEnabled }, { LFX_V2_EVENT_SERVICE: '  ' }, STUBS.proxy, STUBS.resolver).getNativeStatus({} as Request)
    ).toBe('off');
  });

  it('is off for a person without the flag', async () => {
    expect(await make(false).source.getNativeStatus({} as Request)).toBe('off');
  });

  it('getNativeStatus stays flag-only: the register page is the backstop and asks nothing of the event service', async () => {
    const { source, resolveFromService, proxyRequest } = make(true);
    expect(await source.getNativeStatus({} as Request)).toBe('native');
    expect(resolveFromService).not.toHaveBeenCalled();
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('flagged + resolve 200 + native_registration true: native', async () => {
    const { source, proxyRequest } = make(true);
    expect(await source.getRegistrationAnswer({} as Request, EVENTS[0])).toEqual({ status: 'native' });
    expect(proxyRequest.mock.calls[0].slice(1, 4)).toEqual(['LFX_V2_EVENT_SERVICE', '/events/uid-1/settings', 'GET']);
  });

  it('flagged + resolve 200 + native_registration false or missing: off', async () => {
    expect(await make(true, undefined, { native_registration: false }).source.getRegistrationAnswer({} as Request, EVENTS[0])).toEqual({ status: 'off' });
    expect(await make(true, undefined, {}).source.getRegistrationAnswer({} as Request, EVENTS[0])).toEqual({ status: 'off' });
  });

  it('not_served: off, carrying its Cvent registration url', async () => {
    const { source, proxyRequest } = make(true, { kind: 'not_served', registrationUrl: 'https://cvent.me/served-elsewhere' });
    expect(await source.getRegistrationAnswer({} as Request, EVENTS[0])).toEqual({ status: 'off', cventRegistrationUrl: 'https://cvent.me/served-elsewhere' });
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('not_served without a url, not_found, and no answer (503, timeout, outage): off', async () => {
    for (const answer of [{ kind: 'not_served' }, { kind: 'not_found' }, null] as Answer[]) {
      expect(await make(true, answer).source.getRegistrationAnswer({} as Request, EVENTS[0])).toEqual({ status: 'off' });
    }
  });

  it('a failing resolve or settings call is off, never native', async () => {
    const throwing = make(true);
    throwing.resolveFromService.mockRejectedValueOnce(new Error('boom'));
    expect(await throwing.source.getRegistrationAnswer({} as Request, EVENTS[0])).toEqual({ status: 'off' });
    for (const code of [404, 500, 503]) {
      expect(await make(true, undefined, upstream(code)).source.getRegistrationAnswer({} as Request, EVENTS[0])).toEqual({ status: 'off' });
    }
  });

  it('unflagged, or no event service configured: off with zero event-service calls', async () => {
    const { source, resolveFromService, proxyRequest } = make(false);
    expect(await source.getRegistrationAnswer({} as Request, EVENTS[0])).toEqual({ status: 'off' });
    const noService = new FlagBackedRegistrationModeSource({ isFlagEnabled: async () => true }, {}, { proxyRequest } as never, { resolveFromService } as never);
    expect(await noService.getRegistrationAnswer({} as Request, EVENTS[0])).toEqual({ status: 'off' });
    expect(resolveFromService).not.toHaveBeenCalled();
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('a list with no slug is off without any call', async () => {
    const { source, resolveFromService } = make(true);
    expect(await source.getRegistrationAnswer({} as Request, { slug: null, eventUrl: null, registrationUrl: null })).toEqual({ status: 'off' });
    expect(resolveFromService).not.toHaveBeenCalled();
  });

  it('passes the link code of the registration url to the resolver', async () => {
    const { source, resolveFromService } = make(true);
    await source.getRegistrationAnswer({} as Request, { ...EVENTS[0], registrationUrl: 'https://register.linuxfoundation.org/d/abc123' });
    expect(resolveFromService.mock.calls[0].slice(1)).toEqual(['any-event-2027', 'abc123']);
  });

  it('caches settings per event_uid for 5 minutes, and never an error', async () => {
    const { source, proxyRequest, advance } = make(true);
    await source.getRegistrationAnswer({} as Request, EVENTS[0]);
    await source.getRegistrationAnswer({} as Request, EVENTS[1]);
    expect(proxyRequest).toHaveBeenCalledTimes(1);
    advance(5 * 60 * 1000 + 1);
    await source.getRegistrationAnswer({} as Request, EVENTS[0]);
    expect(proxyRequest).toHaveBeenCalledTimes(2);

    const failing = make(true, undefined, upstream(503));
    await failing.source.getRegistrationAnswer({} as Request, EVENTS[0]);
    await failing.source.getRegistrationAnswer({} as Request, EVENTS[0]);
    expect(failing.proxyRequest).toHaveBeenCalledTimes(2);
  });

  it('flagged list: native only where the service serves it, Cvent url where it does not', async () => {
    const { source, resolveFromService } = make(true);
    resolveFromService.mockImplementation(async (_req, slug) =>
      slug === 'any-event-2027' ? { kind: 'found', eventUid: 'uid-1' } : { kind: 'not_served', registrationUrl: 'https://cvent.me/b' }
    );
    const resolved = await new RegistrationModeResolver(source).resolveMany({} as Request, EVENTS);
    expect(resolved[0]).toEqual({ mode: 'native', url: '/events/any-event-2027/register' });
    expect(resolved[1].mode).toBe('cvent');
    expect(resolved[1].url).toContain('https://cvent.me/b');
  });

  it('not flagged: the Cvent link, or the event page when there is none', async () => {
    const resolved = await new RegistrationModeResolver(make(false).source).resolveMany({} as Request, EVENTS);
    expect(resolved.map((r) => r.mode)).toEqual(['cvent', 'other']);
  });
});
