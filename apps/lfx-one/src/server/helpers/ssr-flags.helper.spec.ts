// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_REGISTRATION_FLAG, GROUPS_REDESIGN_FLAG, MEETINGS_REDESIGN_FLAG, PROFILE_REDESIGN_FLAG, VOTES_REDESIGN_FLAG } from '@lfx-one/shared/constants';
import { User } from '@lfx-one/shared/interfaces';
import { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveSsrFlags } from './ssr-flags.helper';

const isFlagEnabled = vi.fn();

vi.mock('../services/launchdarkly-server.service', () => ({
  LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled }) },
}));

// As the `/**` SSR mount sees it: `path` is always `/`.
const request = (url: string): Request => ({ path: '/', originalUrl: url }) as Request;
const user = { preferred_username: 'pat', username: 'pat-other', name: 'Pat Viewer', email: 'pat@example.org' } as User;

describe('resolveSsrFlags', () => {
  beforeEach(() => {
    isFlagEnabled.mockReset().mockResolvedValue(true);
  });

  it('evaluates the redesign flag for a meeting page with the browser context', async () => {
    const req = request('/meetings/91000000001?occurrence=1700000000000');

    expect(await resolveSsrFlags(req, user)).toEqual({ meetingsRedesign: true });
    expect(isFlagEnabled).toHaveBeenCalledWith(req, MEETINGS_REDESIGN_FLAG, false, { key: 'pat', name: 'Pat Viewer', email: 'pat@example.org' });
  });

  it.each(['/project/meetings?project=synthetic', '/foundation/meetings', '/projects/synthetic-project/calendar?committee=x'])(
    'evaluates the redesign flag for the lens list or public calendar %s',
    async (path) => {
      expect(await resolveSsrFlags(request(path), user)).toEqual({ meetingsRedesign: true });
    }
  );

  it.each([
    '/meetings',
    '/meetings/create',
    '/meetings/123/details',
    '/groups',
    '/project/groups/create',
    '/project/meetings/create',
    '/org/meetings',
    '/projects/synthetic-project/groups',
    '/votes',
    '/votes/create',
    '/project/votes/create',
    '/foundation/votes/abc123',
    '/org/votes',
    '/u/ada-lovelace',
  ])('skips %s', async (path) => {
    expect(await resolveSsrFlags(request(path), user)).toEqual({});
    expect(isFlagEnabled).not.toHaveBeenCalled();
  });

  it.each(['/profile', '/profile/identities?success=profile_token_obtained', '/account', '/account/password'])(
    'evaluates the profile redesign flag for %s with the browser context',
    async (path) => {
      const req = request(path);

      expect(await resolveSsrFlags(req, user)).toEqual({ profileRedesign: true });
      expect(isFlagEnabled).toHaveBeenCalledExactlyOnceWith(req, PROFILE_REDESIGN_FLAG, false, { key: 'pat', name: 'Pat Viewer', email: 'pat@example.org' });
    }
  );

  it('evaluates event-registration for the register page, and answers no for a signed-out visitor (#8130)', async () => {
    const req = request('/events/summit/register?utm_source=mail');

    expect(await resolveSsrFlags(req, user)).toEqual({ eventRegisterLook: true });
    // No context of its own: the one the BFF's `requireOffered` evaluates with.
    expect(isFlagEnabled).toHaveBeenCalledExactlyOnceWith(req, EVENT_REGISTRATION_FLAG, false);
    expect(await resolveSsrFlags(req, null)).toEqual({ eventRegisterLook: false });
  });

  it.each(['/events/summit', '/events/summit/share-kit'])('asks for no register flag on %s', async (path) => {
    expect(await resolveSsrFlags(request(path), user)).toEqual({});
  });

  it.each(['/project/groups?project=synthetic', '/foundation/groups'])('evaluates the groups redesign flag for %s with the browser context', async (path) => {
    const req = request(path);

    expect(await resolveSsrFlags(req, user)).toEqual({ groupsRedesign: true });
    expect(isFlagEnabled).toHaveBeenCalledExactlyOnceWith(req, GROUPS_REDESIGN_FLAG, false, { key: 'pat', name: 'Pat Viewer', email: 'pat@example.org' });
  });

  it.each(['/groups/group-1', '/project/groups/group-1?project=synthetic', '/foundation/groups/group-1'])(
    'evaluates the groups redesign flag for the group page %s',
    async (path) => {
      expect(await resolveSsrFlags(request(path), user)).toEqual({ groupsRedesign: true });
    }
  );

  it.each(['/groups/create', '/project/groups/create', '/groups/group-1/edit'])('asks for no flag on %s', async (path) => {
    expect(await resolveSsrFlags(request(path), user)).toEqual({});
  });

  it.each(['/project/votes?project=synthetic', '/foundation/votes'])('evaluates the votes redesign flag for %s with the browser context', async (path) => {
    const req = request(path);

    expect(await resolveSsrFlags(req, user)).toEqual({ votesRedesign: true });
    expect(isFlagEnabled).toHaveBeenCalledExactlyOnceWith(req, VOTES_REDESIGN_FLAG, false, { key: 'pat', name: 'Pat Viewer', email: 'pat@example.org' });
  });

  it('keeps the votes redesign off when the flag is off', async () => {
    isFlagEnabled.mockResolvedValue(false);

    expect(await resolveSsrFlags(request('/foundation/votes'), user)).toEqual({ votesRedesign: false });
  });

  it('leaves the votes redesign off for a signed-out render without asking', async () => {
    expect(await resolveSsrFlags(request('/project/votes'), null)).toEqual({ votesRedesign: false });
    expect(isFlagEnabled).not.toHaveBeenCalled();
  });

  it.each(['/project/groups', '/groups/group-1'])('leaves the groups redesign off for a signed-out render of %s without asking', async (path) => {
    expect(await resolveSsrFlags(request(path), null)).toEqual({ groupsRedesign: false });
    expect(isFlagEnabled).not.toHaveBeenCalled();
  });

  it('leaves the profile redesign off for a signed-out render of /account/identities without asking', async () => {
    const path = '/account/identities';
    expect(await resolveSsrFlags(request(path), null)).toEqual({ profileRedesign: false });
    expect(isFlagEnabled).not.toHaveBeenCalled();
  });

  it('evaluates the redesign flag for the meeting not-found page, which the redesign also pairs', async () => {
    expect(await resolveSsrFlags(request('/meetings/not-found'), user)).toEqual({ meetingsRedesign: true });
  });

  it('evaluates signed-out visitors as one anonymous context', async () => {
    isFlagEnabled.mockResolvedValue(false);
    const req = request('/meetings/123?password=secret');

    expect(await resolveSsrFlags(req, null)).toEqual({ meetingsRedesign: false });
    expect(isFlagEnabled).toHaveBeenCalledWith(req, MEETINGS_REDESIGN_FLAG, false, { key: 'anonymous-meeting-visitor', anonymous: true });
  });

  it('evaluates the meetings flag for signed-in readers of the meetings docs only', async () => {
    const req = request('/docs/meetings/dashboard');

    expect(await resolveSsrFlags(req, user)).toEqual({ meetingsRedesign: true });
    expect(isFlagEnabled).toHaveBeenCalledWith(req, MEETINGS_REDESIGN_FLAG, false, { key: 'pat', name: 'Pat Viewer', email: 'pat@example.org' });
    isFlagEnabled.mockClear();

    expect(await resolveSsrFlags(request('/docs/Meetings/Dashboard/'), user)).toEqual({ meetingsRedesign: true });
    expect(await resolveSsrFlags(request('/docs/%6Deetings/dashboard'), user)).toEqual({ meetingsRedesign: true });
    expect(await resolveSsrFlags(request('/docs/meetings;source=help/dashboard'), user)).toEqual({ meetingsRedesign: true });
    isFlagEnabled.mockClear();
    expect(await resolveSsrFlags(request('/docs/meetings/dashboard'), null)).toEqual({});
    expect(await resolveSsrFlags(request('/docs/votes/faq'), user)).toEqual({});
    expect(await resolveSsrFlags(request('/docs'), user)).toEqual({});
    expect(isFlagEnabled).not.toHaveBeenCalled();
  });

  it('skips other pages for signed-out visitors', async () => {
    expect(await resolveSsrFlags(request('/votes/123'), null)).toEqual({});
    expect(isFlagEnabled).not.toHaveBeenCalled();
  });

  it('falls back to the username claim like the browser does', async () => {
    await resolveSsrFlags(request('/meetings/123'), { 'https://sso.linuxfoundation.org/claims/username': 'claimed' } as unknown as User);

    expect(isFlagEnabled).toHaveBeenCalledWith(expect.anything(), MEETINGS_REDESIGN_FLAG, false, { key: 'claimed', name: '', email: '' });
  });

  it('keeps the default when the user has no key', async () => {
    expect(await resolveSsrFlags(request('/meetings/123'), {} as User)).toEqual({ meetingsRedesign: false });
    expect(isFlagEnabled).not.toHaveBeenCalled();
  });
});
