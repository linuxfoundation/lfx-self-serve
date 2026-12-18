// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_TRAINING_NEUTRAL_LEARNER_LABEL } from '@lfx-one/shared/constants';
import type { OrgPeopleSource, OrgTrainingGroupEmployee } from '@lfx-one/shared/interfaces';

import { displayText } from './display-text.helper';

/**
 * One learner of the group drawer. An account company's row keeps its contact id. A CDP company's learner with no usable name (empty, blank or an address) is
 * names-only: it is labelled neutrally, its person key is never sent (the row key is its position) and the row opens no person.
 */
export function orgTrainingGroupEmployee(
  people: OrgPeopleSource,
  row: { CONTACT_ID: string; NAME: string | null; JOB_TITLE: string | null },
  index: number
): OrgTrainingGroupEmployee {
  if (people === 'account') return { contactId: row.CONTACT_ID, name: row.NAME ?? row.CONTACT_ID, jobTitle: row.JOB_TITLE ?? null };
  const name = displayText(row.NAME);
  if (!name) return { contactId: `unnamed-${index}`, name: ORG_TRAINING_NEUTRAL_LEARNER_LABEL, jobTitle: null, openable: false };
  return { contactId: row.CONTACT_ID, name, jobTitle: displayText(row.JOB_TITLE) };
}
