// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Stubs for the program Activity tab (linuxfoundation/lfx-mentorship#503): the `mentorship-activity-log` flag override,
 * the access check and the activity read, with synthetic data only. The activity stub records the query of every read
 * it answered, so a spec can assert the filters the tab sent.
 *
 * The rows are the BFF's response, already mapped: hiding a mentor's own actions and resolving member names happen on
 * the server, where `mentorship-activity.service.spec.ts` covers them.
 */

import { FEATURE_FLAG_OVERRIDE_STORAGE_KEY, MENTORSHIP_ACTIVITY_LOG_FLAG } from '@lfx-one/shared/constants';
import { MentorshipActivityAccess, MentorshipActivityResponse, MentorshipProgramActivity } from '@lfx-one/shared/interfaces';
import { Page } from '@playwright/test';

import { ADMIN_OPEN_TERM_NAME, ADMIN_PROGRAM_ID, fulfillAdminJson } from './mentorship-admin-program.helper';

const ACTIVITY_PATH = `/api/mentorship/admin/programs/${ADMIN_PROGRAM_ID}/activity`;
const ACCESS_PATH = `${ACTIVITY_PATH}/access`;

/** An ISO time `hours` before now, so rows land under "Today" whatever the run's clock. */
export const hoursAgo = (hours: number): string => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

export const activityRowId = (n: number): string => `a${String(n).padStart(7, '0')}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`;

/** A program edit, a term closed by Mentorship's own job, a mentor added and an email invitation, newest first. */
export const ACTIVITY_ROWS: MentorshipProgramActivity[] = [
  {
    id: activityRowId(1),
    occurredAt: hoursAgo(0.5),
    subject: 'program',
    objectName: null,
    action: 'updated',
    label: 'Edited',
    actor: { kind: 'person', displayName: 'Test Admin', avatarUrl: null },
    changes: [
      { field: 'name', label: 'Name', kind: 'value', before: 'Test Program Old', after: 'Test Program Admin' },
      { field: 'description', label: 'Description', kind: 'text', before: 'The old description.', after: 'The new description.' },
      { field: 'skills', label: 'Skills', kind: 'set', added: ['Rust'], removed: ['Perl'] },
    ],
  },
  {
    id: activityRowId(2),
    occurredAt: hoursAgo(1),
    subject: 'term',
    objectName: ADMIN_OPEN_TERM_NAME,
    action: 'updated',
    label: 'Closed',
    actor: { kind: 'system', displayName: 'System', avatarUrl: null },
    changes: [],
  },
  {
    id: activityRowId(3),
    occurredAt: hoursAgo(1.5),
    subject: 'mentor',
    objectName: 'Test Mentor',
    action: 'created',
    label: 'Added',
    actor: { kind: 'person', displayName: 'Test Admin', avatarUrl: null },
    changes: [],
  },
  {
    id: activityRowId(4),
    occurredAt: hoursAgo(2),
    subject: 'mentor',
    objectName: 'Email invitation',
    action: 'created',
    label: 'Invited',
    actor: { kind: 'person', displayName: 'Test Admin', avatarUrl: null },
    changes: [],
  },
];

/** `count` simple rows, newest first, for paging. */
export const manyActivityRows = (count: number): MentorshipProgramActivity[] =>
  Array.from({ length: count }, (_, index) => ({ ...ACTIVITY_ROWS[2], id: activityRowId(100 + index), occurredAt: hoursAgo(0.01 * (index + 1)) }));

/** Turns `mentorship-activity-log` on (or off) in the browser before the app boots. */
export async function setActivityFlag(page: Page, enabled = true): Promise<void> {
  await page.addInitScript(
    ([storageKey, flagKey, value]) => {
      const current = JSON.parse(window.localStorage.getItem(storageKey as string) ?? '{}');
      window.localStorage.setItem(storageKey as string, JSON.stringify({ ...current, [flagKey as string]: value }));
    },
    [FEATURE_FLAG_OVERRIDE_STORAGE_KEY, MENTORSHIP_ACTIVITY_LOG_FLAG, enabled] as const
  );
}

/** Answers the access check, and records each time it was asked. */
export async function stubActivityAccess(page: Page, canView: boolean, asked: string[] = []): Promise<void> {
  await page.route(
    (url) => url.pathname === ACCESS_PATH,
    (route) => {
      asked.push(route.request().url());
      return fulfillAdminJson(route, { canView } satisfies MentorshipActivityAccess);
    }
  );
}

/**
 * Answers the activity read with `respond(query)`: a response body, or an error status. Records each query, so a spec
 * can assert the filters sent.
 */
export async function stubActivity(
  page: Page,
  respond: (query: URLSearchParams) => MentorshipActivityResponse | number,
  queries: URLSearchParams[] = []
): Promise<void> {
  await page.route(
    (url) => url.pathname === ACTIVITY_PATH,
    (route) => {
      const query = new URL(route.request().url()).searchParams;
      queries.push(query);
      const answer = respond(query);
      return typeof answer === 'number' ? fulfillAdminJson(route, { error: 'unavailable' }, answer) : fulfillAdminJson(route, answer);
    }
  );
}
