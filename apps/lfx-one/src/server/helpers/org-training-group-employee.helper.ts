// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_TRAINING_NEUTRAL_LEARNER_LABEL } from '@lfx-one/shared/constants';
import type { OrgPeopleSource, OrgTrainingGroupEmployee } from '@lfx-one/shared/interfaces';

/**
 * One learner of the group drawer. An account company's row keeps its contact id. A CDP company's learner with no name is
 * names-only: it is labelled neutrally, its person key is never sent (the row key is its position) and the row opens no person.
 */
export function orgTrainingGroupEmployee(
  people: OrgPeopleSource,
  row: { CONTACT_ID: string; NAME: string | null; JOB_TITLE: string | null },
  index: number
): OrgTrainingGroupEmployee {
  if (people === 'account') return { contactId: row.CONTACT_ID, name: row.NAME ?? row.CONTACT_ID, jobTitle: row.JOB_TITLE ?? null };
  if (!row.NAME) return { contactId: `unnamed-${index}`, name: ORG_TRAINING_NEUTRAL_LEARNER_LABEL, jobTitle: null, openable: false };
  return { contactId: row.CONTACT_ID, name: row.NAME, jobTitle: row.JOB_TITLE ?? null };
}
