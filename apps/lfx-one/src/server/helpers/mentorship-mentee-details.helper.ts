// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MentorshipMenteeDetails,
  MentorshipMenteeDetailsOtherApplication,
  MentorshipUpstreamMenteeDetails,
  MentorshipUpstreamMenteeDetailsOtherApplication,
} from '@lfx-one/shared/interfaces';
import { isHttpUrl } from '@lfx-one/shared/utils';

import { MENTORSHIP_ADMIN_APPLICATION_STATUS_MAP } from '../constants';
import { toIsoDate } from './date-format.helper';

/** The skills with blanks and repeats dropped, since the page keys its chips on them. */
const toSkills = (skills: string[] | undefined): string[] => [...new Set((skills ?? []).map((skill) => skill.trim()).filter(Boolean))];

/**
 * A profile link the page may open, or none. The mentee typed it and upstream does not check it, so it is kept only as an
 * absolute `http` or `https` address without a user name in it (`https://github.com@evil.example` opens evil.example). One
 * typed without a scheme gets `https://` when it starts with LinkedIn's or GitHub's own host. Returned as parsed, since a
 * browser reads `https:github.com/x`, as typed, as a path on this site. Not `normalizeToUrl`: that one
 * logs the value it refuses, and reads an email address as a link.
 */
const toProfileLink = (link: string | undefined): string | undefined => {
  const typed = (link ?? '').trim();
  const url = /^(?:[a-z0-9-]+\.)?(?:linkedin|github)\.com(?:\/|$)/i.test(typed) ? `https://${typed}` : typed;
  if (!isHttpUrl(url, true)) return undefined;
  const { href, username, password } = new URL(url);
  return username || password ? undefined : href;
};

const toApplication = (application: MentorshipUpstreamMenteeDetailsOtherApplication): MentorshipMenteeDetailsOtherApplication => ({
  programId: application.program.id,
  programName: application.program.name,
  status: MENTORSHIP_ADMIN_APPLICATION_STATUS_MAP[application.status],
  prerequisitesDone: application.prerequisites_done,
  createdOn: toIsoDate(application.created_on) ?? '',
});

/**
 * Upstream's mentee details as the page reads them. Built field by field, so a field upstream adds later reaches the browser
 * only once it is listed here.
 */
export const mapMentorshipMenteeDetails = (details: MentorshipUpstreamMenteeDetails): MentorshipMenteeDetails => {
  const linkedinUrl = toProfileLink(details.linkedin_url);
  const githubUrl = toProfileLink(details.github_url);
  return {
    userId: details.user_id,
    name: details.name ?? '',
    email: details.email ?? '',
    ...(details.avatar_url && { avatarUrl: details.avatar_url }),
    introduction: details.introduction ?? '',
    country: details.country?.trim() ?? '',
    skills: toSkills(details.skills),
    improvementSkills: toSkills(details.improvement_skills),
    additionalNotes: details.additional_notes?.trim() ?? '',
    ...(linkedinUrl && { linkedinUrl }),
    ...(githubUrl && { githubUrl }),
    hasPublicPage: details.has_public_page,
    application: {
      id: details.application.id,
      termName: details.application.term.name,
      ...toApplication(details.application),
    },
    note: details.note?.trim() ?? '',
    otherApplications: (details.other_applications ?? []).map(toApplication),
  };
};
