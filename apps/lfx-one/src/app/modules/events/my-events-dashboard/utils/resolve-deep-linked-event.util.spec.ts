// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MyEvent, MyEventsResponse } from '@lfx-one/shared/interfaces';
import { firstValueFrom, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { resolveDeepLinkedEvent$ } from './resolve-deep-linked-event.util';

// Regression coverage for PR #2247 review (Copilot): matching must be by id, not by response
// ordering — a regression to `response.data[0]` would pass silently against the e2e mock, which
// only ever returns a single matching row.
describe('resolveDeepLinkedEvent$', () => {
  const buildEvent = (id: string): MyEvent =>
    ({
      id,
      name: `Event ${id}`,
      url: '',
      registrationUrl: null,
      foundation: 'Linux Foundation',
      startDate: '2026-06-30T00:00:00.000Z',
      date: 'Jun 30–Jul 2, 2026',
      location: 'Seattle, WA',
      role: 'Attendee',
      status: 'Registered',
    }) as MyEvent;

  const buildResponse = (data: MyEvent[]): MyEventsResponse => ({ data, total: data.length, pageSize: 10, offset: 0 });

  it('returns the row matching the requested id, even when an earlier row does not match', async () => {
    const target = buildEvent('evt-2');
    const response = buildResponse([buildEvent('evt-1'), target, buildEvent('evt-3')]);

    const result = await firstValueFrom(resolveDeepLinkedEvent$(of(response), 'evt-2', 'visa request'));

    expect(result).toEqual(target);
  });

  it('returns null when no row matches the requested id', async () => {
    const response = buildResponse([buildEvent('evt-1'), buildEvent('evt-3')]);

    const result = await firstValueFrom(resolveDeepLinkedEvent$(of(response), 'evt-2', 'visa request'));

    expect(result).toBeNull();
  });

  it('matches a travel fund event by its platform id and returns it with its Salesforce id', async () => {
    const target = { ...buildEvent('sf-2'), platformEventId: 'platform-2' };
    const response = buildResponse([{ ...buildEvent('sf-1'), platformEventId: 'platform-1' }, target]);

    const result = await firstValueFrom(resolveDeepLinkedEvent$(of(response), 'platform-2', 'travel fund request'));

    expect(result).toEqual(target);
    expect(result).toMatchObject({ id: 'sf-2' });
  });

  it('prefers a row whose id (Salesforce event id) matches over an earlier row whose platform id matches', async () => {
    const platformMatch = { ...buildEvent('sf-1'), platformEventId: 'a0A000000000002AAA' };
    const salesforceMatch = { ...buildEvent('a0A000000000002AAA'), platformEventId: 'platform-2' };
    const response = buildResponse([platformMatch, salesforceMatch]);

    const result = await firstValueFrom(resolveDeepLinkedEvent$(of(response), 'a0A000000000002AAA', 'visa request'));

    expect(result).toEqual(salesforceMatch);
  });

  it('falls back to the platform id for a visa letter deep link that still carries it', async () => {
    const target = { ...buildEvent('a0A000000000003AAA'), platformEventId: 'platform-3' };
    const response = buildResponse([{ ...buildEvent('a0A000000000004AAA'), platformEventId: 'platform-4' }, target]);

    const result = await firstValueFrom(resolveDeepLinkedEvent$(of(response), 'platform-3', 'visa request'));

    expect(result).toEqual(target);
  });

  it('normalizes a failed fetch into the error sentinel', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const result = await firstValueFrom(
      resolveDeepLinkedEvent$(
        throwError(() => new Error('network error')),
        'evt-2',
        'visa request'
      )
    );

    expect(result).toBe('error');
  });
});
