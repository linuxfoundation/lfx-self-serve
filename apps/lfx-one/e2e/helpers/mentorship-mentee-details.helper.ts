// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Stubs for Mentee details (linuxfoundation/lfx-mentorship#559), the page a mentee's name opens on the admin and mentor
 * program pages. Synthetic data only.
 */

import { MentorshipMenteeDetails, MentorshipMentorProgramDetail } from '@lfx-one/shared/interfaces';
import { Page } from '@playwright/test';

import { MENTOR_PROGRAMS_URL } from './mentor-profile.helper';
import { ADMIN_PROGRAM_ID, ADMIN_PROGRAM_PAGE, adminApplicationId, fulfillAdminJson } from './mentorship-admin-program.helper';

/** A row of the stubbed Current Mentees tab. */
export const DETAILS_APPLICATION_ID = adminApplicationId(1);
/** A row of the stubbed Past Mentees tab. */
export const DETAILS_PAST_APPLICATION_ID = adminApplicationId(100);
/** The first of the mentee's applications in other programs. */
export const DETAILS_OTHER_PROGRAM_ID = '6b222222-2222-4222-8222-222222222222';
export const DETAILS_MENTOR_PROGRAM_URL = `${MENTOR_PROGRAMS_URL}/${ADMIN_PROGRAM_ID}`;

export function menteeDetails(overrides: Partial<MentorshipMenteeDetails> = {}): MentorshipMenteeDetails {
  return {
    userId: '6a111111-1111-4111-8111-111111111111',
    name: 'Test Applicant 01',
    email: 'test.applicant.1@example.com',
    introduction: '<p>A synthetic introduction.</p>',
    country: 'EG',
    skills: ['Go', 'Kubernetes'],
    improvementSkills: ['Code review'],
    additionalNotes: 'Synthetic additional notes.',
    linkedinUrl: 'https://www.linkedin.com/in/test-applicant',
    githubUrl: 'https://github.com/test-applicant',
    hasPublicPage: false,
    application: {
      id: DETAILS_APPLICATION_ID,
      programId: ADMIN_PROGRAM_ID,
      programName: ADMIN_PROGRAM_PAGE.program.name,
      termName: 'Test Term Open',
      status: 'pending',
      prerequisitesDone: true,
      createdOn: '2026-07-10',
    },
    note: '',
    otherApplications: [
      { programId: DETAILS_OTHER_PROGRAM_ID, programName: 'Test Program Two', status: 'declined', prerequisitesDone: true, createdOn: '2026-05-02' },
      {
        programId: '6c222222-2222-4222-8222-222222222222',
        programName: 'Test Program Three',
        status: 'withdrawn',
        prerequisitesDone: false,
        createdOn: '2026-04-01',
      },
    ],
    ...overrides,
  };
}

/** Answers every Mentee details read with `details`, with the id it was asked for, or with an error status. Returns the ids read. */
export async function stubMenteeDetails(page: Page, details: MentorshipMenteeDetails = menteeDetails(), failWith?: number): Promise<string[]> {
  const read: string[] = [];
  await page.route('**/api/mentorship/applications/*/mentee-details', (route) => {
    const id = new URL(route.request().url()).pathname.split('/').slice(-2)[0];
    read.push(id);
    if (failWith) return fulfillAdminJson(route, { error: 'stubbed' }, failWith);
    return fulfillAdminJson(route, { ...details, application: { ...details.application, id } });
  });
  return read;
}

/** Answers the mentor program read with one applicant; `notes`, keyed by application id, is read on every request. */
export async function stubMentorProgram(page: Page, notes: Record<string, string> = {}): Promise<void> {
  await page.route(`**/api/mentorship/mentor/programs/${ADMIN_PROGRAM_ID}`, (route) => {
    const person = {
      id: DETAILS_APPLICATION_ID,
      name: 'Test Applicant 01',
      email: 'test.applicant.1@example.com',
      status: 'pending' as const,
      termName: 'Test Term Open',
      note: notes[DETAILS_APPLICATION_ID],
    };
    const body: MentorshipMentorProgramDetail = {
      program: {
        id: ADMIN_PROGRAM_ID,
        slug: 'test-program-admin',
        name: ADMIN_PROGRAM_PAGE.program.name,
        projectName: 'Test Project',
        status: 'accepting',
        stats: { mentees: 0, tasksToReview: 0, applicants: 1 },
      },
      tabCounts: { tasks: 0, mentees: 0, applicants: 1 },
      mentees: [],
      applicants: [{ ...person, createdOn: '2026-07-10', updatedOn: '2026-07-20' }],
    };
    return fulfillAdminJson(route, body);
  });
}
