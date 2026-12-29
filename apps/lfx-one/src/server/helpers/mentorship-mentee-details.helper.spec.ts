// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import type { MentorshipUpstreamMenteeDetails } from '@lfx-one/shared/interfaces';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mapMentorshipMenteeDetails } from './mentorship-mentee-details.helper';

const upstream = (overrides: Partial<MentorshipUpstreamMenteeDetails> = {}): MentorshipUpstreamMenteeDetails => ({
  user_id: 'u1',
  has_public_page: false,
  application: {
    id: 'a1',
    status: 'pending',
    created_on: '2026-11-14T22:15:00Z',
    prerequisites_done: true,
    program: { id: 'p1', name: 'Program One' },
    term: { id: 't1', name: '2027 Spring' },
  },
  ...overrides,
});

const application = {
  id: 'a1',
  status: 'pending',
  createdOn: '2026-11-14',
  prerequisitesDone: true,
  programId: 'p1',
  programName: 'Program One',
  termName: '2027 Spring',
};

describe('mapMentorshipMenteeDetails', () => {
  afterEach(() => vi.restoreAllMocks());

  it('maps every field', () => {
    expect(
      mapMentorshipMenteeDetails(
        upstream({
          name: 'Test Mentee',
          email: 'test.mentee@example.com',
          avatar_url: 'https://avatars.example/t.png',
          introduction: '<p>Hi</p>',
          country: 'EG',
          skills: ['Go', ' Go ', ''],
          improvement_skills: ['Testing'],
          additional_notes: ' Weekends only. ',
          linkedin_url: 'https://www.linkedin.com/in/test',
          github_url: 'https://github.com/test',
          has_public_page: true,
          note: 'Strong.',
          other_applications: [
            { status: 'hold', created_on: '2026-10-01T00:00:00Z', prerequisites_done: false, program: { id: 'p2', name: 'Program Two' } },
            { status: 'withdrawn', created_on: '2026-09-01T00:00:00Z', prerequisites_done: false, program: { id: 'p3', name: 'Program Three' } },
          ],
        })
      )
    ).toEqual({
      userId: 'u1',
      name: 'Test Mentee',
      email: 'test.mentee@example.com',
      avatarUrl: 'https://avatars.example/t.png',
      introduction: '<p>Hi</p>',
      country: 'EG',
      skills: ['Go'],
      improvementSkills: ['Testing'],
      additionalNotes: 'Weekends only.',
      linkedinUrl: 'https://www.linkedin.com/in/test',
      githubUrl: 'https://github.com/test',
      hasPublicPage: true,
      application,
      note: 'Strong.',
      otherApplications: [
        // `hold` reads as pending, as on the program pages.
        { programId: 'p2', programName: 'Program Two', status: 'pending', prerequisitesDone: false, createdOn: '2026-10-01' },
        { programId: 'p3', programName: 'Program Three', status: 'withdrawn', prerequisitesDone: false, createdOn: '2026-09-01' },
      ],
    });
  });

  it('reads a profile with nothing filled in as empty, and passes on no field it does not list', () => {
    const details = { ...upstream(), phone: '+20 100 000 0000' } as MentorshipUpstreamMenteeDetails;

    expect(mapMentorshipMenteeDetails(details)).toEqual({
      userId: 'u1',
      name: '',
      email: '',
      introduction: '',
      country: '',
      skills: [],
      improvementSkills: [],
      additionalNotes: '',
      hasPublicPage: false,
      application,
      note: '',
      otherApplications: [],
    });
  });

  it.each([
    ['linkedin.com/in/test', 'github.com/test'],
    [' www.linkedin.com/in/test ', 'GitHub.com/test'],
  ])('gives %s and %s the scheme they were typed without', (linkedin, github) => {
    const mapped = mapMentorshipMenteeDetails(upstream({ linkedin_url: linkedin, github_url: github }));

    expect(mapped.linkedinUrl).toBe(`https://${linkedin.trim()}`);
    expect(mapped.githubUrl).toBe('https://github.com/test');
  });

  it.each(['https:github.com/test', 'https:/github.com/test', 'https:\\\\github.com\\test'])('returns %s as an absolute address', (link) => {
    expect(mapMentorshipMenteeDetails(upstream({ github_url: link })).githubUrl).toBe('https://github.com/test');
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,x',
    'ftp://example.com/x',
    'my profile',
    '',
    'jane@example.com',
    'mailto:jane@example.com',
    'jane.doe',
    'github.com.evil.example/x',
    'https://github.com@evil.example/x',
    'first line\nsecond line',
  ])('drops the link %j, and logs nothing of it', (link) => {
    const logs = (['debug', 'info', 'log', 'warn', 'error'] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => undefined));
    const mapped = mapMentorshipMenteeDetails(upstream({ linkedin_url: link, github_url: link }));

    expect(mapped).not.toHaveProperty('linkedinUrl');
    expect(mapped).not.toHaveProperty('githubUrl');
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  });
});
