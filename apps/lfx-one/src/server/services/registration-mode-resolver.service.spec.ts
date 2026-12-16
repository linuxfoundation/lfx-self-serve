// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

vi.mock('@lfx-one/shared/constants', () => ({ REGISTRATION_RESOLVE_TIMEOUT_MS: 50 }));
vi.mock('@lfx-one/shared/utils', async () => vi.importActual('../../../../../packages/shared/src/utils/event-registration-link.utils'));
vi.mock('./registration-mode-source.service', () => ({ FlagBackedRegistrationModeSource: class {} }));

import type { NativeRegistrationStatus } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { RegistrationModeResolver } from './registration-mode-resolver.service';

const req = {} as Request;
const CVENT = 'https://cvent.me/abc123';
const make = (status: NativeRegistrationStatus) => {
  const getNativeStatus = vi.fn(async () => status);
  return { resolver: new RegistrationModeResolver({ getNativeStatus }), getNativeStatus };
};
const input = { slug: 'my-event-2027', eventUrl: 'https://events.linuxfoundation.org/my-event-2027/', registrationUrl: CVENT };

describe('RegistrationModeResolver', () => {
  it('native: in-app register route', async () => {
    expect(await make('native').resolver.resolve(req, input)).toEqual({ mode: 'native', url: '/events/my-event-2027/register' });
  });
  it('mixed: in-app register route, mode mixed', async () => {
    expect(await make('mixed').resolver.resolve(req, input)).toEqual({ mode: 'mixed', url: '/events/my-event-2027/register' });
  });
  it('cvent: registration url with default tracking when the switch is off', async () => {
    const out = await make('off').resolver.resolve(req, input);
    expect(out.mode).toBe('cvent');
    const params = new URL(out.url as string).searchParams;
    expect(params.get('utm_source')).toBe('lfx-one');
    expect(params.get('utm_campaign')).toBe('my-event-2027');
  });
  it('switch on but Cvent unavailable falls back to cvent', async () => {
    expect((await make('unavailable').resolver.resolve(req, input)).mode).toBe('cvent');
  });
  it('other: non-Cvent event page when there is no registration url', async () => {
    const out = await make('off').resolver.resolve(req, { ...input, registrationUrl: null, eventUrl: 'https://lu.ma/my-event-2027' });
    expect(out).toEqual({ mode: 'other', url: 'https://lu.ma/my-event-2027' });
  });
  it('other keeps incoming utm and ref but adds no defaults', async () => {
    const out = await make('off').resolver.resolve(req, { ...input, registrationUrl: null, eventUrl: 'https://lu.ma/my-event-2027' }, 'utm_source=x&ref=y');
    const params = new URL(out.url as string).searchParams;
    expect(params.get('utm_source')).toBe('x');
    expect(params.get('ref')).toBe('y');
    expect(params.has('utm_medium')).toBe(false);
  });
  it('resolveMany rejects when the source is slower than the deadline', async () => {
    const resolver = new RegistrationModeResolver({ getNativeStatus: () => new Promise(() => undefined) });
    await expect(resolver.resolveMany(req, [input])).rejects.toThrow('timed out');
  });
  it('none: nothing usable, or a Cvent-host event page with no registration url', async () => {
    expect(await make('off').resolver.resolve(req, { slug: null, eventUrl: null, registrationUrl: null })).toEqual({ mode: 'none', url: null });
    expect((await make('off').resolver.resolve(req, { ...input, registrationUrl: null, eventUrl: 'https://cvent.me/x' })).mode).toBe('none');
  });
  it('drops an unsafe registration url and falls through', async () => {
    const out = await make('off').resolver.resolve(req, { ...input, registrationUrl: 'javascript:alert(1)', eventUrl: null });
    expect(out).toEqual({ mode: 'none', url: null });
  });
  it('does not ask the source when there is no slug', async () => {
    const { resolver, getNativeStatus } = make('native');
    expect((await resolver.resolve(req, { ...input, slug: null })).mode).toBe('cvent');
    expect(getNativeStatus).not.toHaveBeenCalled();
  });
  it('keeps incoming utm, ref and click ids on the cvent url without duplicate keys', async () => {
    const out = await make('off').resolver.resolve(req, input, 'utm_source=x&ref=friend&gclid=G1');
    const params = new URL(out.url as string).searchParams;
    expect(params.getAll('utm_source')).toEqual(['x']);
    expect(params.get('ref')).toBe('friend');
    expect(params.get('gclid')).toBe('G1');
  });
  it('resolveMany asks the source once per slug', async () => {
    const { resolver, getNativeStatus } = make('native');
    const out = await resolver.resolveMany(req, [input, input, { ...input, slug: null }]);
    expect(out.map((o) => o.mode)).toEqual(['native', 'native', 'cvent']);
    expect(getNativeStatus).toHaveBeenCalledTimes(1);
  });

  it('resolveMany asks for one answer per distinct slug and prefers the not_served Cvent url over the warehouse one, with tracking', async () => {
    const getRegistrationAnswer = vi.fn(async () => ({ status: 'off' as const, cventRegistrationUrl: 'https://cvent.me/from-service' }));
    const resolver = new RegistrationModeResolver({ getNativeStatus: vi.fn(), getRegistrationAnswer });
    const out = await resolver.resolveMany(req, [input, input]);
    expect(getRegistrationAnswer).toHaveBeenCalledTimes(1);
    expect(out[0].mode).toBe('cvent');
    expect(out[0].url).toContain('https://cvent.me/from-service');
    expect(out[0].url).not.toContain('abc123');
    expect(new URL(out[0].url as string).searchParams.get('utm_source')).toBeTruthy();
  });

  it('resolveMany falls back to the legacy link when the answer is off without a service url', async () => {
    const getRegistrationAnswer = vi.fn(async () => ({ status: 'off' as const }));
    const out = await new RegistrationModeResolver({ getNativeStatus: vi.fn(), getRegistrationAnswer }).resolveMany(req, [input]);
    expect(out[0].mode).toBe('cvent');
    expect(out[0].url).toContain('cvent.me/abc123');
  });

  it('resolveMany still rejects when the answer is slower than the deadline', async () => {
    const getRegistrationAnswer = vi.fn(() => new Promise<never>(() => undefined));
    await expect(new RegistrationModeResolver({ getNativeStatus: vi.fn(), getRegistrationAnswer }).resolveMany(req, [input])).rejects.toThrow('timed out');
  });
});
