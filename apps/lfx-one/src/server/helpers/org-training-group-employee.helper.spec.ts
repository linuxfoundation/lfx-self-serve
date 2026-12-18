// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { orgTrainingGroupEmployee } from './org-training-group-employee.helper';

describe('orgTrainingGroupEmployee', () => {
  it('never sends the person key of a CDP learner with no name, and opens no person for it', () => {
    const learner = orgTrainingGroupEmployee('cdp', { CONTACT_ID: 'cdp:member-42', NAME: null, JOB_TITLE: 'Engineer' }, 3);

    expect(learner).toEqual({ contactId: 'unnamed-3', name: 'Learner', jobTitle: null, openable: false });
    expect(JSON.stringify(learner)).not.toContain('member-42');
  });

  it.each([
    ['an email address', 'ada@example.com'],
    ['blank text', '   '],
  ])('treats %s as no name for a CDP learner', (_label, name) => {
    const learner = orgTrainingGroupEmployee('cdp', { CONTACT_ID: 'cdp:member-7', NAME: name, JOB_TITLE: null }, 1);

    expect(learner).toEqual({ contactId: 'unnamed-1', name: 'Learner', jobTitle: null, openable: false });
  });

  it('keeps a named CDP learner openable under its person key', () => {
    expect(orgTrainingGroupEmployee('cdp', { CONTACT_ID: 'cdp:member-1', NAME: 'Ada Lovelace', JOB_TITLE: null }, 0)).toEqual({
      contactId: 'cdp:member-1',
      name: 'Ada Lovelace',
      jobTitle: null,
    });
  });

  it('leaves an account row as it was', () => {
    expect(orgTrainingGroupEmployee('account', { CONTACT_ID: '003A', NAME: null, JOB_TITLE: 'Engineer' }, 0)).toEqual({
      contactId: '003A',
      name: '003A',
      jobTitle: 'Engineer',
    });
  });
});
