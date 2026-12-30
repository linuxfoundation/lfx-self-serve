// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MentorshipUpstreamApplicationStatus } from './mentorship-mentee.interface';
import type { MentorshipMenteeStatus } from './mentorship.interface';

/** A program or term reference on upstream's mentee details. */
export interface MentorshipUpstreamMenteeDetailsRef {
  id: string;
  name: string;
}

/** One of the mentee's applications on upstream's mentee details. `prerequisites_done` splits `pending` into Applied and Tasks Completed. */
export interface MentorshipUpstreamMenteeDetailsOtherApplication {
  status: MentorshipUpstreamApplicationStatus;
  created_on: string;
  prerequisites_done: boolean;
  program: MentorshipUpstreamMenteeDetailsRef;
}

/** The application the details were opened from. */
export interface MentorshipUpstreamMenteeDetailsApplication extends MentorshipUpstreamMenteeDetailsOtherApplication {
  id: string;
  term: MentorshipUpstreamMenteeDetailsRef;
}

/**
 * Upstream `GET /mentorship/v1/applications/{id}/mentee-details`, for the program's admins and mentors. Upstream leaves out
 * a field the mentee has no value for, and does not check the links.
 */
export interface MentorshipUpstreamMenteeDetails {
  user_id: string;
  name?: string;
  email?: string;
  avatar_url?: string;
  /** Rich text (HTML), or plain text on an older profile. */
  introduction?: string;
  /** ISO country code, or free text on an older profile. */
  country?: string;
  skills?: string[];
  improvement_skills?: string[];
  additional_notes?: string;
  linkedin_url?: string;
  github_url?: string;
  has_public_page: boolean;
  application: MentorshipUpstreamMenteeDetailsApplication;
  /** The reviewer note of `application`. */
  note?: string;
  /** Newest first, in every status. */
  other_applications?: MentorshipUpstreamMenteeDetailsOtherApplication[];
}

/** One of the mentee's applications in another program, on Mentee details. */
export interface MentorshipMenteeDetailsOtherApplication {
  programId: string;
  programName: string;
  status: MentorshipMenteeStatus;
  /** Splits `pending` into Applied and Tasks Completed. */
  prerequisitesDone: boolean;
  /** ISO `YYYY-MM-DD` application date; empty when upstream sends none. */
  createdOn: string;
}

/** The application Mentee details was opened from. */
export interface MentorshipMenteeDetailsApplication extends MentorshipMenteeDetailsOtherApplication {
  id: string;
  termName: string;
}

/** `GET /api/mentorship/applications/:applicationId/mentee-details`: what a program's admins and mentors may read about a mentee. */
export interface MentorshipMenteeDetails {
  userId: string;
  name: string;
  email: string;
  avatarUrl?: string;
  /** Rich text (HTML); sanitize before rendering. */
  introduction: string;
  /** ISO country code, or free text on an older profile. */
  country: string;
  skills: string[];
  improvementSkills: string[];
  additionalNotes: string;
  /** Set only when the stored link is an `http` or `https` address; a bare LinkedIn or GitHub host gets `https://`. */
  linkedinUrl?: string;
  githubUrl?: string;
  hasPublicPage: boolean;
  application: MentorshipMenteeDetailsApplication;
  note: string;
  otherApplications: MentorshipMenteeDetailsOtherApplication[];
}

/** Which program page Mentee details was opened from; it decides the back link and the note route. */
export type MentorshipMenteeDetailsSide = 'admin' | 'mentor';

/** Why Mentee details could not be shown: the caller may not review the application, it does not exist, or the read failed. */
export type MentorshipMenteeDetailsError = 'no-access' | 'not-found' | 'failed';

/** An application on Mentee details with its display labels. */
export interface MentorshipMenteeDetailsApplicationRow extends MentorshipMenteeDetailsOtherApplication {
  statusLabel: string;
  statusBadgeClass: string;
  createdLabel: string;
}
