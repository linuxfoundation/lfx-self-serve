// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

vi.mock('./logger.service', () => ({ logger: { warning: vi.fn() } }));
vi.mock('./event-uid-resolver.service', () => ({ EventUidResolver: class {} }));
vi.mock('./microservice-proxy.service', () => ({ MicroserviceProxyService: class {} }));

import { EventServiceNativeGate } from './event-service-native-gate.service';

const req = {} as never;
const make = (settings: unknown, resolved: { eventUid: string } | null = { eventUid: 'uid-1' }) => {
  const proxyRequest = vi.fn(async () => {
    if (settings instanceof Error) throw settings;
    return settings;
  });
  const resolve = vi.fn(async () => resolved);
  return { gate: new EventServiceNativeGate({ proxyRequest } as never, { resolve } as never), proxyRequest };
};

describe('EventServiceNativeGate', () => {
  it('is true when the service says native_registration, read with only LFX_V2_EVENT_SERVICE', async () => {
    const { gate, proxyRequest } = make({ native_registration: true });
    expect(await gate.isNative(req, 'summit')).toBe(true);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/events/uid-1/settings', 'GET');
  });

  it('is false when native_registration is off, absent, or the event is unknown', async () => {
    expect(await make({ native_registration: false }).gate.isNative(req, 's')).toBe(false);
    expect(await make({}).gate.isNative(req, 's')).toBe(false);
    const unknown = make({ native_registration: true }, null);
    expect(await unknown.gate.isNative(req, 's')).toBe(false);
    expect(unknown.proxyRequest).not.toHaveBeenCalled();
  });

  it('with registration_lookup on and native off, is true only for an accepted registration', async () => {
    const lookup = (registration: unknown) => {
      const proxyRequest = vi.fn(async (_r: unknown, _s: string, path: string) =>
        path.endsWith('/settings') ? { native_registration: false, registration_lookup: true } : registration
      );
      return { gate: new EventServiceNativeGate({ proxyRequest } as never, { resolve: async () => ({ eventUid: 'uid-1' }) } as never), proxyRequest };
    };
    const accepted = lookup({ status: 'Accepted' });
    expect(await accepted.gate.isNative(req, 's')).toBe(true);
    expect(accepted.proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/events/uid-1/registration', 'GET');
    expect(await lookup({ status: 'Pending' }).gate.isNative(req, 's')).toBe(false);
    expect(await lookup(null).gate.isNative(req, 's')).toBe(false);
  });

  it('is false, never throws, when the service errors', async () => {
    expect(await make(Object.assign(new Error('x'), { statusCode: 503 })).gate.isNative(req, 's')).toBe(false);
  });
});
