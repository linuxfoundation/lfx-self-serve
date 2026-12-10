// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

vi.mock('@lfx-one/shared/constants', () => ({ EVENT_REGISTRATION_CONFIG_FLAG: 'event-registration-config' }));
vi.mock('@lfx-one/shared/interfaces', () => ({}));
vi.mock('@lfx-one/shared/server', async () => {
  const actual = await vi.importActual<typeof import('../../../../../packages/shared/src/server/registration-template-schema.utils')>(
    '../../../../../packages/shared/src/server/registration-template-schema.utils'
  );
  return { parseEventRegistrationConfigEntry: actual.parseEventRegistrationConfigEntry };
});
vi.mock('./launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: () => ({ getJsonFlag: vi.fn() }) } }));

const { ListedConfigEventsService } = await import('./listed-config-events.service');

const NOW = new Date('2026-12-10T00:00:00.000Z');
const listing = { name: 'Example Test Event', startDate: '2027-03-02T09:00:00.000Z', foundation: 'Example Foundation' };

function serviceReturning(flag: unknown) {
  return new ListedConfigEventsService({ getJsonFlag: vi.fn().mockResolvedValue(flag) } as never);
}

describe('ListedConfigEventsService', () => {
  it('lists enabled, upcoming entries that carry a listing, keyed by slug', async () => {
    const events = await serviceReturning({ 'test-one-page-form-2027': { enabled: true, testersOnly: true, listing } }).getListedEvents({} as never, NOW);

    expect(events).toEqual([{ slug: 'test-one-page-form-2027', listing, testersOnly: true }]);
  });

  it('prefers an entry slug over its flag key', async () => {
    const events = await serviceReturning({ 'internal-key': { slug: 'public-slug', enabled: true, listing } }).getListedEvents({} as never, NOW);

    expect(events[0].slug).toBe('public-slug');
  });

  it.each([
    ['the empty default every non-tester receives', {}],
    ['a disabled entry', { a: { enabled: false, listing } }],
    ['an entry without a listing', { a: { enabled: true } }],
    ['a malformed listing', { a: { enabled: true, listing: { name: '', startDate: 'soon' } } }],
    ['a past event', { a: { enabled: true, listing: { ...listing, startDate: '2026-01-01T00:00:00.000Z' } } }],
    ['a non-object flag value', 'on'],
    ['an array', []],
    ['null', null],
  ])('lists nothing for %s', async (_label, flag) => {
    await expect(serviceReturning(flag).getListedEvents({} as never, NOW)).resolves.toEqual([]);
  });
});
