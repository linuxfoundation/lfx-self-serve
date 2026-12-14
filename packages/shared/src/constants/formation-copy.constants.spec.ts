// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { FORMATION_ACTIVITY_ACTION_LABELS, FORMATION_PIPELINE_PATH, MY_FORMATIONS_PIPELINE_LINK_QUERY_PARAMS, MY_FORMATIONS_COPY } from './formation.constants';
import { FORMATION_INVITE_ROLE_OPTIONS } from './formation-people.constants';
import { FORMATION_RECORD_SUCCESS_MESSAGE } from './project-formation.constants';

/** #5635: shared formation copy stays neutral ("formation items"), with no "checklist" wording. */
describe('formation shared copy (#5635)', () => {
  it('words the manage access level and the template-upgrade activity line', () => {
    expect(FORMATION_INVITE_ROLE_OPTIONS.find((option) => option.value === 'manage')?.description).toBe('Can also assign and edit formation items.');
    expect(FORMATION_ACTIVITY_ACTION_LABELS.template_upgraded).toBe('upgraded the formation template');
  });

  it.each([
    ['record success toast', [FORMATION_RECORD_SUCCESS_MESSAGE]],
    ['invite access-level descriptions', FORMATION_INVITE_ROLE_OPTIONS.map((option) => option.description)],
    ['template activity lines', [FORMATION_ACTIVITY_ACTION_LABELS.template_expanded, FORMATION_ACTIVITY_ACTION_LABELS.template_upgraded]],
  ])('has no "checklist" wording in the %s', (_name, strings) => {
    for (const text of strings) {
      expect(text).not.toMatch(/checklist/i);
    }
  });
});

describe('My Formations copy (#5922)', () => {
  it('words the callout and link, and points at the LF root Pipeline', () => {
    expect(MY_FORMATIONS_COPY.pipelineCallout).toBe('Track every project in formation on the Pipeline.');
    expect(MY_FORMATIONS_COPY.pipelineLink).toBe('Open the Pipeline');
    expect(FORMATION_PIPELINE_PATH).toBe('/foundation/formations');
    expect(MY_FORMATIONS_PIPELINE_LINK_QUERY_PARAMS).toEqual({ project: 'tlf' });
  });

  it('describes the page as the projects in formation the caller belongs to', () => {
    expect(MY_FORMATIONS_COPY.description).toBe("Projects in formation you're part of, across all foundations and projects.");
    expect(MY_FORMATIONS_COPY.emptySubtitle).toBe('Projects in formation where you hold a role or sit on a group will appear here.');
  });

  it('has no "checklist" wording in any My Formations string', () => {
    const strings = [
      MY_FORMATIONS_COPY.description,
      MY_FORMATIONS_COPY.emptySubtitle,
      MY_FORMATIONS_COPY.pipelineCallout,
      MY_FORMATIONS_COPY.pipelineLink,
      MY_FORMATIONS_COPY.noMeeting,
      MY_FORMATIONS_COPY.searchPlaceholder,
      MY_FORMATIONS_COPY.errorMessage,
      MY_FORMATIONS_COPY.openFormationAriaLabel('Acme'),
    ];
    for (const text of strings) {
      expect(text).not.toMatch(/checklist|formation items|\d+ of \d+|blocking/i);
    }
  });
});
