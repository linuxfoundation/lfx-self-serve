// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The import graph transitively reaches Angular's partially-compiled @angular/common,
// which needs the JIT compiler under vitest.
import '@angular/compiler';

import { MENTORSHIP_ACTIVITY_LOG_FLAG, MENTORSHIP_ACTIVITY_MAX_PAGES } from '@lfx-one/shared/constants';
import type { MentorshipHistoryEvent, MentorshipHistoryPage } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

const { MentorshipActivityService } = await import('./mentorship-activity.service');
const { MicroserviceError, ResourceNotFoundError } = await import('../errors');
const { logger } = await import('./logger.service');

const PROGRAM_ID = '00000000-0000-4000-8000-000000000001';
const req = { path: `/programs/${PROGRAM_ID}/activity` } as unknown as Request;

function termEvent(id: string, before: string, after: string, actorRef = 'user:jrivera'): MentorshipHistoryEvent {
  return {
    event_id: id,
    resource: { type: 'mentorship_program_term', uid: 'term-1' },
    action: 'updated',
    occurred_at: '2026-12-09T14:30:00Z',
    attribution: { actor_ref: actorRef },
    content: { before: { status: before, name: '2027 Spring' }, after: { status: after, name: '2027 Spring' } },
  };
}

describe('MentorshipActivityService', () => {
  let proxyRequest: ReturnType<typeof vi.fn>;
  let checkSingleAccessStrict: ReturnType<typeof vi.fn>;
  let isFlagEnabled: ReturnType<typeof vi.fn>;
  let service: InstanceType<typeof MentorshipActivityService>;

  let natsRequest: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    MentorshipActivityService.clearNameCacheForTests();
    natsRequest = vi.fn();
    proxyRequest = vi.fn();
    checkSingleAccessStrict = vi.fn(async () => true);
    isFlagEnabled = vi.fn(async () => true);
    service = new MentorshipActivityService(
      { proxyRequest } as never,
      { checkSingleAccessStrict } as never,
      { isFlagEnabled } as never,
      { getCodec: () => ({ encode: (value: string) => value, decode: (value: string) => value }), request: natsRequest } as never
    );
  });

  describe('canView', () => {
    it('is true for an auditor while the flag is on', async () => {
      await expect(service.canView(req, PROGRAM_ID)).resolves.toBe(true);
      expect(isFlagEnabled).toHaveBeenCalledWith(req, MENTORSHIP_ACTIVITY_LOG_FLAG, false);
      expect(checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'mentorship_program', id: PROGRAM_ID, access: 'auditor' });
    });

    it('is false while the flag is off, without an access check', async () => {
      isFlagEnabled.mockResolvedValue(false);
      await expect(service.canView(req, PROGRAM_ID)).resolves.toBe(false);
      expect(checkSingleAccessStrict).not.toHaveBeenCalled();
    });

    it('is false for a viewer who is not an auditor, such as a mentor', async () => {
      checkSingleAccessStrict.mockResolvedValue(false);
      await expect(service.canView(req, PROGRAM_ID)).resolves.toBe(false);
    });

    it('is false, with a warning, when the access check fails', async () => {
      checkSingleAccessStrict.mockRejectedValue(new Error('access check down'));
      await expect(service.canView(req, PROGRAM_ID)).resolves.toBe(false);
      expect(logger.warning).toHaveBeenCalled();
    });
  });

  describe('getProgramActivity', () => {
    it('is not found while the flag is off, and calls nothing upstream', async () => {
      isFlagEnabled.mockResolvedValue(false);
      await expect(service.getProgramActivity(req, PROGRAM_ID, {})).rejects.toBeInstanceOf(ResourceNotFoundError);
      expect(checkSingleAccessStrict).not.toHaveBeenCalled();
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('refuses a viewer who is not an auditor with 403, without reading the history', async () => {
      checkSingleAccessStrict.mockResolvedValue(false);
      await expect(service.getProgramActivity(req, PROGRAM_ID, {})).rejects.toMatchObject({ statusCode: 403 });
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('answers 503 when the access check fails', async () => {
      checkSingleAccessStrict.mockRejectedValue(new Error('access check down'));
      const error = await service.getProgramActivity(req, PROGRAM_ID, {}).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(MicroserviceError);
      expect(error).toMatchObject({ statusCode: 503 });
    });

    it('follows page_token to the end and returns the rows newest first', async () => {
      proxyRequest
        .mockResolvedValueOnce({ events: [termEvent('e1', 'open', 'closed')], page_token: 'next' } satisfies MentorshipHistoryPage)
        .mockResolvedValueOnce({ events: [termEvent('e2', 'closed', 'open')] } satisfies MentorshipHistoryPage);

      const activity = await service.getProgramActivity(req, PROGRAM_ID, {});

      expect(activity.truncated).toBeUndefined();
      expect(activity.data.map((row) => [row.id, row.label])).toEqual([
        ['e2', 'Reopened'],
        ['e1', 'Closed'],
      ]);
      expect(proxyRequest).toHaveBeenNthCalledWith(1, req, 'LFX_V2_SERVICE', '/query/resources/history', 'GET', {
        parent: `mentorship_program:${PROGRAM_ID}`,
        page_size: 100,
      });
      expect(proxyRequest).toHaveBeenNthCalledWith(2, req, 'LFX_V2_SERVICE', '/query/resources/history', 'GET', {
        parent: `mentorship_program:${PROGRAM_ID}`,
        page_size: 100,
        page_token: 'next',
      });
    });

    it('narrows the read by the action and dates, then keeps only the chosen label', async () => {
      proxyRequest.mockResolvedValue({ events: [termEvent('e1', 'open', 'closed'), termEvent('e2', 'closed', 'deleted')] } satisfies MentorshipHistoryPage);

      const { data } = await service.getProgramActivity(req, PROGRAM_ID, {
        action: 'term-deleted',
        from: '2026-12-01T00:00:00.000Z',
        to: '2026-12-09T23:59:59.999Z',
      });

      expect(data.map((row) => row.id)).toEqual(['e2']);
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources/history', 'GET', {
        parent: `mentorship_program:${PROGRAM_ID}`,
        page_size: 100,
        type: 'mentorship_program_term',
        filters_or: ['action:updated', 'action:deleted'],
        date_field: 'occurred_at',
        date_from: '2026-12-01T00:00:00.000Z',
        date_to: '2026-12-09T23:59:59.999Z',
      });
    });

    it('drops entries with no content and a mentor withdrawing their own request', async () => {
      const withdrew: MentorshipHistoryEvent = {
        ...termEvent('e2', '', ''),
        resource: { type: 'mentorship_program_member', uid: 'member-1' },
        attribution: { actor_ref: 'user:slee' },
        content: {
          before: { member_type: 'mentor', status: 'requested', username: 'slee' },
          after: { member_type: 'mentor', status: 'withdrawn', username: 'slee' },
        },
      };
      proxyRequest.mockResolvedValue({ events: [{ ...termEvent('e1', 'open', 'closed'), content: null }, withdrew] } satisfies MentorshipHistoryPage);

      await expect(service.getProgramActivity(req, PROGRAM_ID, {})).resolves.toEqual({ data: [] });
    });

    it('stops at the page limit, warns, and marks the result truncated', async () => {
      proxyRequest.mockResolvedValue({ events: [], page_token: 'again' } satisfies MentorshipHistoryPage);

      await expect(service.getProgramActivity(req, PROGRAM_ID, {})).resolves.toEqual({ data: [], truncated: true });

      expect(proxyRequest).toHaveBeenCalledTimes(MENTORSHIP_ACTIVITY_MAX_PAGES);
      expect(logger.warning).toHaveBeenCalled();
    });

    it('lists the fields an edit changed', async () => {
      proxyRequest.mockResolvedValue({
        events: [{ ...termEvent('e1', 'open', 'open'), content: { before: { status: 'open', name: 'Old' }, after: { status: 'open', name: 'New' } } }],
      } satisfies MentorshipHistoryPage);

      const { data } = await service.getProgramActivity(req, PROGRAM_ID, {});

      expect(data[0].changes).toEqual([{ field: 'name', label: 'Name', kind: 'value', before: 'Old', after: 'New' }]);
    });

    describe('member names', () => {
      const member = (id: string, username: string | null): MentorshipHistoryEvent => ({
        ...termEvent(id, '', ''),
        resource: { type: 'mentorship_program_member', uid: `member-${id}` },
        action: 'created',
        attribution: { actor_ref: 'user:admin' },
        content: { before: null, after: { member_type: 'mentor', status: 'invited', username } },
      });
      const metadata = (data: Record<string, unknown> | null, success = true, error?: string) => ({ data: JSON.stringify({ success, data, error }) });

      it('names each member once by their profile, and leaves an email invitation alone', async () => {
        proxyRequest.mockResolvedValue({ events: [member('e1', 'slee'), member('e2', 'slee'), member('e3', null)] } satisfies MentorshipHistoryPage);
        natsRequest.mockResolvedValue(metadata({ given_name: 'Sam', family_name: 'Lee' }));

        const { data } = await service.getProgramActivity(req, PROGRAM_ID, {});

        expect(data.map((row) => row.objectName)).toEqual(['Email invitation', 'Sam Lee', 'Sam Lee']);
        expect(natsRequest).toHaveBeenCalledTimes(1);
        expect(natsRequest).toHaveBeenCalledWith(expect.any(String), 'slee', expect.anything());
      });

      it('keeps the LF username when the lookup fails or finds no one, and warns about a failure', async () => {
        proxyRequest.mockResolvedValue({ events: [member('e1', 'gone'), member('e2', 'down')] } satisfies MentorshipHistoryPage);
        natsRequest.mockImplementation(async (_subject: string, username: string) => {
          if (username === 'down') throw new Error('nats down');
          return metadata(null, false, 'user not found');
        });

        const { data } = await service.getProgramActivity(req, PROGRAM_ID, {});

        expect(data.map((row) => row.objectName)).toEqual(['down', 'gone']);
        expect(logger.warning).toHaveBeenCalled();
      });

      it('remembers the provider "does not exist" reply as a miss', async () => {
        proxyRequest.mockResolvedValue({ events: [member('e1', 'gone')] } satisfies MentorshipHistoryPage);
        natsRequest.mockResolvedValue(metadata(null, false, 'The user does not exist.'));

        const first = await service.getProgramActivity(req, PROGRAM_ID, {});
        await service.getProgramActivity(req, PROGRAM_ID, {});

        expect(first.data[0].objectName).toBe('gone');
        expect(logger.warning).not.toHaveBeenCalled();
        expect(natsRequest).toHaveBeenCalledTimes(1);
      });

      it('does not remember an unsuccessful reply that is not a miss', async () => {
        proxyRequest.mockResolvedValue({ events: [member('e1', 'slee')] } satisfies MentorshipHistoryPage);
        natsRequest.mockResolvedValueOnce(metadata(null, false, 'failed to reach the identity provider')).mockResolvedValueOnce(metadata({ name: 'Sam Lee' }));

        const first = await service.getProgramActivity(req, PROGRAM_ID, {});
        const second = await service.getProgramActivity(req, PROGRAM_ID, {});

        expect(first.data[0].objectName).toBe('slee');
        expect(logger.warning).toHaveBeenCalledWith(req, expect.any(String), expect.any(String), expect.objectContaining({ failed: 1 }));
        expect(second.data[0].objectName).toBe('Sam Lee');
        expect(natsRequest).toHaveBeenCalledTimes(2);
      });

      it('shares one lookup between concurrent loads', async () => {
        proxyRequest.mockResolvedValue({ events: [member('e1', 'slee')] } satisfies MentorshipHistoryPage);
        natsRequest.mockResolvedValue(metadata({ name: 'Sam Lee' }));

        await Promise.all([service.getProgramActivity(req, PROGRAM_ID, {}), service.getProgramActivity(req, PROGRAM_ID, {})]);

        expect(natsRequest).toHaveBeenCalledTimes(1);
      });

      it('keeps the usernames it had no time left to look up', async () => {
        const usernames = Array.from({ length: 9 }, (_, index) => `user${index}`);
        proxyRequest.mockResolvedValue({ events: usernames.map((username, index) => member(`e${index}`, username)) } satisfies MentorshipHistoryPage);
        let now = 1_000;
        vi.spyOn(Date, 'now').mockImplementation(() => now);
        natsRequest.mockImplementation(async () => {
          now += 10_000; // the first batch outlasts the budget, so the second never starts
          return metadata({ name: 'Named' });
        });

        const { data } = await service.getProgramActivity(req, PROGRAM_ID, {});

        expect(data.filter((row) => row.objectName === 'Named')).toHaveLength(8);
        expect(data.filter((row) => row.objectName?.startsWith('user'))).toHaveLength(1);
        expect(logger.warning).toHaveBeenCalledWith(req, expect.any(String), expect.any(String), expect.objectContaining({ failed: 0, skipped_by_budget: 1 }));
        vi.restoreAllMocks();
      });

      it('reuses a looked-up name on the next request, and retries a failed one', async () => {
        proxyRequest.mockResolvedValue({ events: [member('e1', 'slee'), member('e2', 'down')] } satisfies MentorshipHistoryPage);
        natsRequest.mockImplementation(async (_subject: string, username: string) => {
          if (username === 'down') throw new Error('nats down');
          return metadata({ name: 'Sam Lee' });
        });

        await service.getProgramActivity(req, PROGRAM_ID, {});
        await service.getProgramActivity(req, PROGRAM_ID, {});

        expect(natsRequest.mock.calls.filter(([, username]) => username === 'slee')).toHaveLength(1);
        expect(natsRequest.mock.calls.filter(([, username]) => username === 'down')).toHaveLength(2);
      });
    });

    it('passes an upstream failure through', async () => {
      const upstream = new MicroserviceError('History unavailable', 503, 'SERVICE_UNAVAILABLE', { service: 'LFX_V2_SERVICE' });
      proxyRequest.mockRejectedValue(upstream);
      await expect(service.getProgramActivity(req, PROGRAM_ID, {})).rejects.toBe(upstream);
    });
  });
});
