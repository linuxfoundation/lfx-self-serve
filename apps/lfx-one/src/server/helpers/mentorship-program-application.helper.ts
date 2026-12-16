// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MENTORSHIP_ADMIN_MENTEE_STATUS_FILTER_LABELS,
  MENTORSHIP_ADMIN_MENTEES_EXPORT_UNNAMED_TASK_COLUMN,
  MENTORSHIP_TASK_FILE_PAGE_PATH,
} from '@lfx-one/shared/constants';
import {
  MentorshipAdminMenteesExportFileLinks,
  MentorshipAdminMenteeTab,
  MentorshipApplicantTask,
  MentorshipMenteeStatus,
  MentorshipProgramApplicant,
  MentorshipProgramMentee,
  MentorshipTermTasksRead,
  MentorshipUpstreamApplicationStatus,
  MentorshipUpstreamProgramApplicationRow,
  MentorshipUpstreamTask,
} from '@lfx-one/shared/interfaces';
import { isUuid, mentorshipApplicantDisplayStatus } from '@lfx-one/shared/utils';

import { MENTORSHIP_ADMIN_APPLICATION_STATUS_MAP, MENTORSHIP_MENTOR_PROGRAM_TASK_STATUS_MAP } from '../constants';
import { toIsoDate } from './date-format.helper';

/** One task on a program detail row, the same for a mentor and for an administrator. */
export const mapMentorshipProgramTask = (task: MentorshipUpstreamTask): MentorshipApplicantTask => {
  const mapped: MentorshipApplicantTask = {
    id: task.id,
    name: task.name ?? '',
    description: task.description ?? '',
    status: MENTORSHIP_MENTOR_PROGRAM_TASK_STATUS_MAP[task.status],
    prerequisite: task.category === 'prerequisite',
    createdOn: task.created_on,
    updatedOn: task.updated_on,
    hasSubmission: !!task.file,
    requiresFileSubmission: !!task.submit_file,
  };
  const dueOn = toIsoDate(task.due_date);
  if (dueOn) mapped.dueOn = dueOn;
  return mapped;
};

/**
 * One program detail row, from an application of the program. `statusMap` says how each upstream status
 * reads for the caller, since a mentor sees `hold` as pending. A row carries tasks when `tasks` is given
 * and none when they were not read, and the applicant's user id only when it is a UUID.
 */
export const mapMentorshipProgramApplicationRow = (
  application: MentorshipUpstreamProgramApplicationRow,
  termName: string,
  tasks: readonly MentorshipUpstreamTask[] | undefined,
  statusMap: Readonly<Record<MentorshipUpstreamApplicationStatus, MentorshipMenteeStatus>>
): MentorshipProgramMentee => {
  const mentee: MentorshipProgramMentee = {
    id: application.application_id,
    name: application.name ?? '',
    email: application.email ?? '',
    status: statusMap[application.status],
    tasksSubmitted: application.tasks_submitted,
    tasksTotal: application.tasks_total,
    termName: application.term?.name ?? termName,
  };
  if (application.avatar_url) mentee.avatarUrl = application.avatar_url;
  // Keys the mentee's public page, so only a UUID is kept.
  if (isUuid(application.user_id)) mentee.userId = application.user_id;
  if (application.note) mentee.note = application.note;
  if (tasks) mentee.tasks = tasks.map(mapMentorshipProgramTask);
  return mentee;
};

/**
 * One row of an admin mentee tab. A mentor's row reads `hold` as pending, and so does this one. Tasks are never set:
 * the list route does not read them, the View Tasks click does. `otherApplications` keeps only the entries whose
 * program id is a UUID, since the row links to `/mentorship/admin/:programId`.
 */
export const mapMentorshipAdminApplicantRow = (row: MentorshipUpstreamProgramApplicationRow): MentorshipProgramApplicant => {
  const base = mapMentorshipProgramApplicationRow(row, '', undefined, MENTORSHIP_ADMIN_APPLICATION_STATUS_MAP);
  const applicant: MentorshipProgramApplicant = {
    ...base,
    termId: row.term?.id ?? '',
    createdOn: toIsoDate(row.created_on) ?? '',
    updatedOn: toIsoDate(row.updated_on) ?? '',
  };

  const otherApplications = (row.other_applications ?? [])
    .filter((other) => isUuid(other.program_id))
    .map((other) => ({
      programId: other.program_id,
      programName: other.program_name,
      status: MENTORSHIP_ADMIN_APPLICATION_STATUS_MAP[other.status],
    }));
  if (otherApplications.length > 0) applicant.otherApplications = otherApplications;
  return applicant;
};

/**
 * One data row of a mentee tab's CSV, in `MENTORSHIP_ADMIN_MENTEES_EXPORT_COLUMNS` order. The status reads as the tab's
 * badge shows it: on Current Mentees a pending application is Applied or Tasks Completed, on Past Mentees it stays
 * Pending. Task progress is written `2 of 3`, never `2/3`, which a spreadsheet would read as a date.
 */
export const toMentorshipAdminMenteesExportRow = (applicant: MentorshipProgramApplicant, tab: MentorshipAdminMenteeTab): string[] => [
  applicant.name,
  applicant.email,
  MENTORSHIP_ADMIN_MENTEE_STATUS_FILTER_LABELS[tab === 'current' ? mentorshipApplicantDisplayStatus(applicant) : applicant.status],
  applicant.termName,
  `${applicant.tasksSubmitted ?? 0} of ${applicant.tasksTotal ?? 0}`,
  applicant.createdOn,
  applicant.updatedOn,
];

/**
 * The mentee export's file link columns (lfx-mentorship#530): one per prerequisite task name with a file on an exported
 * application, in the order first seen (applications in export order, each one's tasks in upstream order). A cell is an
 * absolute link to the mentee's file through `MENTORSHIP_TASK_FILE_PAGE_PATH`, or empty; a mentee with two such tasks of
 * one name gets the first. The link carries only the task id, so it opens nothing without signing in. `truncated` passes the
 * term read's on, since a term cut short at the page cap may leave cells empty that should hold a link.
 */
export const toMentorshipAdminMenteesExportFileLinks = (
  applicationIds: readonly string[],
  termTasks: MentorshipTermTasksRead,
  baseUrl: string
): MentorshipAdminMenteesExportFileLinks => {
  const exported = new Set(applicationIds);
  const tasksByApplication = new Map<string, MentorshipUpstreamTask[]>();
  for (const task of termTasks.tasks) {
    if (task.category !== 'prerequisite' || !task.file || !isUuid(task.id) || !task.application_id || !exported.has(task.application_id)) continue;
    tasksByApplication.set(task.application_id, [...(tasksByApplication.get(task.application_id) ?? []), task]);
  }

  const columnOf = (task: MentorshipUpstreamTask): string => task.name?.trim() || MENTORSHIP_ADMIN_MENTEES_EXPORT_UNNAMED_TASK_COLUMN;
  const columns: string[] = [];
  for (const applicationId of applicationIds) {
    for (const task of tasksByApplication.get(applicationId) ?? []) {
      if (!columns.includes(columnOf(task))) columns.push(columnOf(task));
    }
  }

  const cells = new Map<string, string[]>();
  for (const applicationId of applicationIds) {
    const row = columns.map(() => '');
    for (const task of tasksByApplication.get(applicationId) ?? []) {
      const index = columns.indexOf(columnOf(task));
      if (!row[index]) row[index] = `${baseUrl}${MENTORSHIP_TASK_FILE_PAGE_PATH}/${task.id}`;
    }
    cells.set(applicationId, row);
  }
  return { columns, cells, truncated: termTasks.truncated };
};
