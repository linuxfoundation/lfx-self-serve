// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MentorshipMenteeDetails,
  MentorshipMenteeDetailsOtherApplication,
  MentorshipUpstreamMenteeDetails,
  MentorshipUpstreamMenteeDetailsOtherApplication,
} from '@lfx-one/shared/interfaces';
import { normalizeToUrl } from '@lfx-one/shared/utils';

import { MENTORSHIP_ADMIN_APPLICATION_STATUS_MAP } from '../constants';
import { toIsoDate } from './date-format.helper';

/** The skills with blanks and repeats dropped, since the page keys its chips on them. */
const toSkills = (skills: string[] | undefined): string[] => [...new Set((skills ?? []).map((skill) => skill.trim()).filter(Boolean))];

const toApplication = (application: MentorshipUpstreamMenteeDetailsOtherApplication): MentorshipMenteeDetailsOtherApplication => ({
  programId: application.program.id,
  programName: application.program.name,
  status: MENTORSHIP_ADMIN_APPLICATION_STATUS_MAP[application.status],
  prerequisitesDone: application.prerequisites_done,
  createdOn: toIsoDate(application.created_on) ?? '',
});

/**
 * Upstream's mentee details as the page reads them. Built field by field, so a field upstream adds later reaches the browser
 * only once it is listed here. A profile link is kept only as an `http` or `https` address: the mentee typed it and upstream
 * does not check it, and an admin or mentor will open it.
 */
export const mapMentorshipMenteeDetails = (details: MentorshipUpstreamMenteeDetails): MentorshipMenteeDetails => {
  const linkedinUrl = normalizeToUrl(details.linkedin_url ?? '');
  const githubUrl = normalizeToUrl(details.github_url ?? '');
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
