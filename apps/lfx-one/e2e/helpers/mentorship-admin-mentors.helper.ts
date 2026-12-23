// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Stubs for the admin Mentors tab writes (linuxfoundation/lfx-mentorship#238, #483): a stateful mentors read, the
 * `PATCH …/mentors/:id` status change and the `POST …/mentors` invite that Invite again sends. The stub keeps the
 * mentors in memory and applies each accepted write, so the page read that follows shows the change. All data is
 * synthetic.
 */

import { MentorshipAdminMentorsResponse, MentorshipProgramMentor } from '@lfx-one/shared/interfaces';
import { Page, Route } from '@playwright/test';

import { ADMIN_PROGRAM_ID, adminMentorId } from './mentorship-admin-program.helper';

const MENTORS_ROUTE = `**/api/mentorship/admin/programs/${ADMIN_PROGRAM_ID}/mentors*`;
const MENTOR_WRITE_ROUTE = `**/api/mentorship/admin/programs/${ADMIN_PROGRAM_ID}/mentors/*`;

/** LF username of the declined mentor, which Invite again sends. */
export const MENTOR_DECLINED_LFID = 'test-mentor-declined';

/**
 * One mentor per status that offers an action, plus a declined one with no LFID, which offers none: Invite again
 * needs the LFID. Ids are `adminMentorId(n)`.
 */
export const MENTOR_ACTION_MENTORS: MentorshipProgramMentor[] = [
  { name: 'Test Mentor Requested', status: 'requested' },
  { name: 'Test Mentor Pending', status: 'pending' },
  { name: 'Test Mentor Invited', status: 'invited' },
  { name: 'Test Mentor Active', status: 'approved' },
  { name: 'Test Mentor Declined', status: 'declined', lfid: MENTOR_DECLINED_LFID },
  { name: 'Test Mentor No Username', status: 'declined' },
].map(({ name, status, lfid }, index) => ({
  id: adminMentorId(index + 1),
  name,
  email: `test.mentor.${index + 1}@example.com`,
  status: status as MentorshipProgramMentor['status'],
  invitedOn: '2026-03-04',
  profileCreated: status === 'approved',
  ...(lfid ? { lfid } : {}),
}));

export const MENTOR_REQUESTED_ID = MENTOR_ACTION_MENTORS[0].id;
export const MENTOR_PENDING_ID = MENTOR_ACTION_MENTORS[1].id;
export const MENTOR_INVITED_ID = MENTOR_ACTION_MENTORS[2].id;
export const MENTOR_ACTIVE_ID = MENTOR_ACTION_MENTORS[3].id;
export const MENTOR_DECLINED_ID = MENTOR_ACTION_MENTORS[4].id;
export const MENTOR_NO_LFID_ID = MENTOR_ACTION_MENTORS[5].id;

export interface MentorWriteRecord {
  /** The member id of a status change; empty for an invite, which names the mentor in its body. */
  id: string;
  method: string;
  body: Record<string, unknown>;
}

export interface MentorStubState {
  /** The mentors the read answers with; a 204 write changes the matching one's status. */
  mentors: MentorshipProgramMentor[];
  /** Every write received, in order. */
  writes: MentorWriteRecord[];
  /** Number of mentors reads answered. */
  reads: number;
}

export const newMentorStubState = (): MentorStubState => ({ mentors: MENTOR_ACTION_MENTORS.map((mentor) => ({ ...mentor })), writes: [], reads: 0 });

const fulfillJson = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

/**
 * Answers the mentors read from `state.mentors`, and each write with `writeStatus`. A 204 applies it: a status change
 * sets the sent status, and an invite sets the mentor with the sent LFID back to `invited`, as upstream's reinvite does.
 */
export async function stubMentorActions(page: Page, state: MentorStubState, writeStatus = 204): Promise<void> {
  await page.route(MENTORS_ROUTE, (route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as Record<string, unknown>;
      state.writes.push({ id: '', method: 'POST', body });
      if (writeStatus !== 204) return fulfillJson(route, writeStatus, { error: 'stubbed' });

      state.mentors = state.mentors.map((mentor) => (mentor.lfid && mentor.lfid === body['lfid'] ? { ...mentor, status: 'invited' } : mentor));
      return route.fulfill({ status: 204 });
    }
    state.reads += 1;
    return fulfillJson(route, 200, { data: state.mentors, total: state.mentors.length } satisfies MentorshipAdminMentorsResponse);
  });
  await page.route(MENTOR_WRITE_ROUTE, (route) => {
    const request = route.request();
    const id = new URL(request.url()).pathname.split('/').pop() ?? '';
    const body = request.postDataJSON() as Record<string, unknown>;
    state.writes.push({ id, method: request.method(), body });
    if (writeStatus !== 204) return fulfillJson(route, writeStatus, { error: 'stubbed' });

    state.mentors = state.mentors.map((mentor) => (mentor.id === id ? { ...mentor, status: body['status'] as MentorshipProgramMentor['status'] } : mentor));
    return route.fulfill({ status: 204 });
  });
}
