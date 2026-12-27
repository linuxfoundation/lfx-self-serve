// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/logger.service', () => ({ logger: { debug: vi.fn(), warning: vi.fn() } }));

import { logger } from '../services/logger.service';
import { markFormationTeamManagers } from './formation-team-roster.helper';

const COMMITTEE_UID = 'a0000000-0000-0000-0000-000000000001';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

describe('markFormationTeamManagers (#7742)', () => {
  const req = {} as never;
  let granted: string[];
  const request = vi.fn(async (_subject: string, data: Uint8Array) => {
    // Replies come back in any order, so answer in reverse.
    const lines = decoder.decode(data).split('\n').reverse();
    return { data: encoder.encode(lines.map((line) => `${line}\t${granted.includes(line)}`).join('\n')) };
  });
  const nats = { request, getCodec: () => ({ encode: (s: string) => encoder.encode(s), decode: (d: Uint8Array) => decoder.decode(d) }) } as never;
  const onTeam = (user: string) => `team:formation#member@user:${user}`;
  const manages = (user: string) => `committee:${COMMITTEE_UID}#writer@user:${user}`;
  const member = (username?: string) => ({ username, email: 'person@example.com' }) as never;
  const sent = (): string[] => request.mock.calls.flatMap(([, data]) => decoder.decode(data).split('\n'));

  beforeEach(() => {
    vi.clearAllMocks();
    granted = [];
  });

  it('marks only a member who is on the formation team and can manage the group', async () => {
    granted = [onTeam('team-one'), manages('team-one'), manages('plain-writer'), onTeam('no-access')];
    const roster = [member('team-one'), member('plain-writer'), member('no-access'), member('nobody')];

    const result = await markFormationTeamManagers(req, nats, COMMITTEE_UID, roster);

    expect(result.map((m) => m.inherited_manager ?? false)).toEqual([true, false, false, false]);
    expect(request).toHaveBeenCalledWith('lfx.access_check.request', expect.anything(), expect.objectContaining({ timeout: expect.any(Number) }));
  });

  it('asks by the bare username and skips members without a usable one', async () => {
    granted = [onTeam('jdoe'), manages('jdoe')];

    const result = await markFormationTeamManagers(req, nats, COMMITTEE_UID, [member('auth0|jdoe'), member(), member(''), member('two words\nx')]);

    expect(sent()).toEqual([onTeam('jdoe'), manages('jdoe')]);
    expect(result.map((m) => m.inherited_manager ?? false)).toEqual([true, false, false, false]);
  });

  it('sends nothing for a roster with no usernames', async () => {
    await markFormationTeamManagers(req, nats, COMMITTEE_UID, [member()]);

    expect(request).not.toHaveBeenCalled();
  });

  it('keeps each request within the batch size', async () => {
    const roster = Array.from({ length: 120 }, (_, i) => member(`user-${i}`));

    await markFormationTeamManagers(req, nats, COMMITTEE_UID, roster);

    expect(request.mock.calls.map(([, data]) => decoder.decode(data).split('\n').length)).toEqual([100, 20]);
  });

  it('returns the roster unchanged once the overall budget passes, however long the connection takes', async () => {
    vi.useFakeTimers();
    request.mockReturnValueOnce(new Promise(() => {}));
    const roster = [member('team-one')];

    const result = markFormationTeamManagers(req, nats, COMMITTEE_UID, roster);
    await vi.advanceTimersByTimeAsync(2000);

    await expect(result).resolves.toEqual(roster);
    expect(logger.warning).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('sends no second round once the budget has passed', async () => {
    vi.useFakeTimers();
    let reply: () => void = () => {};
    request.mockReturnValueOnce(new Promise((resolve) => (reply = () => resolve({ data: encoder.encode(`${onTeam('team-one')}\ttrue`) }))));

    const result = markFormationTeamManagers(req, nats, COMMITTEE_UID, [member('team-one')]);
    await vi.advanceTimersByTimeAsync(2000);
    await result;
    reply();
    await vi.advanceTimersByTimeAsync(0);

    expect(request).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it.each([
    ['the request fails', () => request.mockRejectedValueOnce(new Error('timeout'))],
    ['the reply is an error', () => request.mockResolvedValueOnce({ data: encoder.encode('failed to extract check requests') })],
  ])('returns the roster unchanged when %s', async (_label, arrange) => {
    arrange();
    const roster = [member('team-one')];

    await expect(markFormationTeamManagers(req, nats, COMMITTEE_UID, roster)).resolves.toEqual(roster);
    expect(logger.warning).toHaveBeenCalled();
  });
});
