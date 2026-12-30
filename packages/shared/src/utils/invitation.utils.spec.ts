// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Unit tests for the pending-invitation pure helpers (LFXV2-2118).
//
// NOTE: this repo has no Angular unit-test runner wired (`ng test` has no target; component testing
// is Playwright E2E only). The accept/decline interaction logic lives in components and is covered
// by E2E; the framework-free row/copy logic is extracted here so it executes under the existing
// Vitest suite (`yarn test` → packages/shared). All fixtures use synthetic placeholder data.

import { describe, expect, it } from 'vitest';

import { NO_COMPANY_ORGANIZATION } from '../constants/committees.constants';
import { PendingInvitation } from '../interfaces/committee.interface';
import type { WorkExperienceEntry } from '../interfaces/profile.interface';
import {
  buildCommitteeOrganizationPayload,
  committeeCompanyRequirementMet,
  committeeOrganizationFormComplete,
  buildInvitationActions,
  buildInvitationSubtext,
  committeeRequiresOrganization,
  currentEmployerFromWorkExperiences,
  findPendingInvitationForCommittee,
  formatInviteExpiry,
  getCommitteeCompanyName,
  invitationRequiresOrganization,
  isInviteExpired,
  isNoCompanyOrganization,
} from './invitation.utils';

/**
 * Minimal WorkExperienceEntry builder — `currentEmployerFromWorkExperiences` only reads
 * `organization`, `organizationId`, `startDate`, and `endDate`, so tests set only those. The
 * required `id`/`jobTitle`/`source` fields carry placeholder defaults so a required field added
 * to `WorkExperienceEntry` fails the return object literal's type-check (`TS2322`) rather than
 * silently arriving as `undefined` at runtime — the drift-catch this PR buys.
 *
 * Trailing `...overrides` matches `meeting()` and `invitation()` in shape. Note this pattern does
 * NOT block callers from wiping a default with an explicit `{ field: undefined }`: `Partial<T>`
 * permits `undefined` on every field (no `exactOptionalPropertyTypes` in the workspace), and the
 * trailing spread wins over the preceding default. See
 * `docs/reviews/shared-and-sql-checklist.md` § 5a; tests that need to model the `undefined`-wiped
 * variant should pass it explicitly.
 */
let workExperienceCounter = 0;
function workExperience(overrides: Partial<WorkExperienceEntry> = {}): WorkExperienceEntry {
  workExperienceCounter += 1;
  return {
    id: `work-${workExperienceCounter}`,
    organization: '',
    startDate: '',
    jobTitle: '',
    source: 'cdp-enriched',
    ...overrides,
  };
}

/** Minimal invitation builder — only the fields the helpers read. */
function invitation(overrides: Partial<PendingInvitation> = {}): PendingInvitation {
  return {
    uid: 'inv-1',
    committee_uid: 'cmte-1',
    committee_name: 'PyTorch TSC',
    invitee_email: 'invitee@example.com',
    status: 'pending',
    created_at: '2026-06-01T00:00:00Z',
    ...overrides,
  };
}

describe('buildInvitationActions', () => {
  it('maps an invitation to an Invitation pending-action with accept/decline identifiers', () => {
    const [action] = buildInvitationActions([invitation({ project_name: 'PyTorch' })]);

    expect(action.type).toBe('Invitation');
    expect(action.buttonText).toBe('Accept');
    expect(action.inviteUid).toBe('inv-1');
    expect(action.committeeUid).toBe('cmte-1');
    expect(action.inviteGroupName).toBe('PyTorch TSC');
  });

  it('uses the project name as the badge, falling back to the committee name', () => {
    expect(buildInvitationActions([invitation({ project_name: 'PyTorch' })])[0].badge).toBe('PyTorch');
    expect(buildInvitationActions([invitation({ project_name: null })])[0].badge).toBe('PyTorch TSC');
  });

  it('degrades the title to "You\'ve been invited to {Group}" when no inviter is known', () => {
    expect(buildInvitationActions([invitation()])[0].text).toBe("You've been invited to PyTorch TSC");
  });

  it('names the inviter in the title when present', () => {
    const [action] = buildInvitationActions([invitation({ inviter_name: 'Nirav Patel' })]);
    expect(action.text).toBe('Nirav Patel invited you to PyTorch TSC');
  });

  it('sets inviteTitlePrefix to the title minus the group name (so the UI links just the name without parsing)', () => {
    expect(buildInvitationActions([invitation()])[0].inviteTitlePrefix).toBe("You've been invited to ");
    expect(buildInvitationActions([invitation({ inviter_name: 'Nirav Patel' })])[0].inviteTitlePrefix).toBe('Nirav Patel invited you to ');
    // text === prefix + committee_name
    const [a] = buildInvitationActions([invitation()]);
    expect(a.text).toBe(`${a.inviteTitlePrefix}PyTorch TSC`);
  });

  it('omits the date when the invite carries no expiry', () => {
    expect(buildInvitationActions([invitation()])[0].date).toBeUndefined();
  });

  it('sets a formatted (not raw ISO) display date when an expiry is present', () => {
    const { date } = buildInvitationActions([invitation({ expires_at: '2026-06-20T12:00:00Z' })])[0];
    expect(date).toBeDefined();
    expect(date).not.toContain('T'); // not the raw ISO timestamp
    expect(date).toMatch(/2026/); // human-readable, includes the year
  });

  it('omits the date when the expiry is an unparseable timestamp', () => {
    expect(buildInvitationActions([invitation({ expires_at: 'not-a-date' })])[0].date).toBeUndefined();
  });

  it('maps each invitation in order', () => {
    const actions = buildInvitationActions([invitation({ uid: 'a' }), invitation({ uid: 'b' })]);
    expect(actions.map((a) => a.inviteUid)).toEqual(['a', 'b']);
  });

  it('carries organization context and the requires-organization flag for the accept flow', () => {
    const org = { id: 'org-1', name: 'Acme Corp', website: 'https://acme.example' };
    const [action] = buildInvitationActions([invitation({ organization: org, enable_voting: true, business_email_required: false })]);

    expect(action.inviteOrganization).toEqual(org);
    expect(action.inviteRequiresOrganization).toBe(true);
  });

  it('sets inviteRequiresOrganization false when neither voting nor business-email rules apply', () => {
    const [action] = buildInvitationActions([invitation({ enable_voting: false, business_email_required: false })]);
    expect(action.inviteRequiresOrganization).toBe(false);
  });

  it('sets inviteRequiresOrganization true when committee flags are missing', () => {
    const [action] = buildInvitationActions([invitation()]);
    expect(action.inviteRequiresOrganization).toBe(true);
  });

  it('carries the owning project slug and tier through for the canonical view link (GH-1566)', () => {
    const [action] = buildInvitationActions([invitation({ project_slug: 'pytorch', is_foundation: false })]);
    expect(action.inviteProjectSlug).toBe('pytorch');
    expect(action.inviteIsFoundation).toBe(false);
  });

  it('normalizes absent project slug/tier to null so the view link falls back to the flat path', () => {
    const [action] = buildInvitationActions([invitation()]);
    expect(action.inviteProjectSlug).toBeNull();
    expect(action.inviteIsFoundation).toBeNull();
  });
});

describe('committeeRequiresOrganization', () => {
  it('returns true when voting is enabled', () => {
    expect(committeeRequiresOrganization({ enable_voting: true })).toBe(true);
  });

  it('returns true when business email is required', () => {
    expect(committeeRequiresOrganization({ business_email_required: true })).toBe(true);
  });

  it('returns false when neither flag is set', () => {
    expect(committeeRequiresOrganization({ enable_voting: false, business_email_required: false })).toBe(false);
  });
});

describe('invitationRequiresOrganization', () => {
  // organization_required precedence (committee-service ≥ v1.1)
  it('returns false when organization_required is false, even if legacy flags are true', () => {
    expect(invitationRequiresOrganization({ organization_required: false, enable_voting: true, business_email_required: true })).toBe(false);
  });

  it('returns true when organization_required is true, even if inviteRequiresOrganization is false', () => {
    expect(invitationRequiresOrganization({ organization_required: true, inviteRequiresOrganization: false })).toBe(true);
  });

  it('falls through when organization_required is null — checks inviteRequiresOrganization next', () => {
    expect(invitationRequiresOrganization({ organization_required: null, inviteRequiresOrganization: false })).toBe(false);
    expect(invitationRequiresOrganization({ organization_required: null, inviteRequiresOrganization: true })).toBe(true);
  });

  it('falls through when organization_required is undefined — checks legacy flags', () => {
    expect(invitationRequiresOrganization({ organization_required: undefined, enable_voting: false, business_email_required: false })).toBe(false);
    expect(invitationRequiresOrganization({ organization_required: undefined, enable_voting: true })).toBe(true);
  });

  // legacy precedence (pre-v1.1 invites without organization_required)
  it('prefers the precomputed inviteRequiresOrganization flag when set', () => {
    expect(invitationRequiresOrganization({ inviteRequiresOrganization: false, enable_voting: true })).toBe(false);
  });

  it('falls back to committee flags when inviteRequiresOrganization is undefined', () => {
    expect(invitationRequiresOrganization({ enable_voting: true })).toBe(true);
  });

  it('requires organization when committee flags are missing (enrichment outage)', () => {
    expect(invitationRequiresOrganization({})).toBe(true);
  });

  it('does not require organization when both flags are explicitly false', () => {
    expect(invitationRequiresOrganization({ enable_voting: false, business_email_required: false })).toBe(false);
  });
});

describe('buildCommitteeOrganizationPayload', () => {
  it('maps form values to the committee-service organization shape (id always null)', () => {
    expect(
      buildCommitteeOrganizationPayload({
        organization: 'Acme Corp',
        organization_url: 'https://acme.example',
        organization_id: 'org-1',
      })
    ).toEqual({
      id: null,
      name: 'Acme Corp',
      website: 'https://acme.example',
    });
  });

  it('returns null when all form fields are empty', () => {
    expect(
      buildCommitteeOrganizationPayload({
        organization: '',
        organization_url: '',
        organization_id: null,
      })
    ).toBeNull();
  });

  it('trims whitespace and treats whitespace-only values as empty', () => {
    expect(
      buildCommitteeOrganizationPayload({
        organization: '  Acme Corp  ',
        organization_url: '  https://acme.example  ',
        organization_id: '  org-1  ',
      })
    ).toEqual({
      id: null,
      name: 'Acme Corp',
      website: 'https://acme.example',
    });

    expect(
      buildCommitteeOrganizationPayload({
        organization: '   ',
        organization_url: '',
        organization_id: null,
      })
    ).toBeNull();
  });
});

describe('no-company members (#7730)', () => {
  it.each([
    ['the value the forms send', NO_COMPANY_ORGANIZATION, true],
    ['the placeholder id alone', { id: '0014100001NrJWnAAN' }, true],
    ['the stored name with no id', { id: '', name: 'Individual - No Account' }, true],
    ['the stored name in another case', { name: ' individual - no account ' }, true],
    ['the other stored wording', { name: 'Individual with No Account' }, true],
    ['the stored name with a long dash', { name: 'Individual \u2013 No Account' }, true],
    ['the second v1 placeholder by name', { name: 'Individual - No Account 20' }, true],
    ['the second v1 placeholder by id and name', { id: '001QP00000d1O8QYAU', name: 'Individual - No Account 20' }, true],
    ['"Individual" next to another placeholder id', { id: '001Kc000002THcsIAG', name: 'Individual' }, true],
    ['"Individual" with no id', { name: 'Individual' }, false],
    ['a real name next to the placeholder id', { id: '0014100001NrJWnAAN', name: 'Example Company' }, false],
    ['that name on a real account', { id: '001000000000001AAA', name: 'Individual - No Account' }, false],
    ['a real company', { name: 'Example Company', website: 'https://company.example' }, false],
    ['an unknown company', { id: null, name: '', website: '' }, false],
    ['nothing', null, false],
  ])('recognises %s', (_description, organization, expected) => {
    expect(isNoCompanyOrganization(organization)).toBe(expected);
  });

  it('shows "Individual", a real name, or nothing when the company is unknown', () => {
    expect(getCommitteeCompanyName(NO_COMPANY_ORGANIZATION)).toBe('Individual');
    expect(getCommitteeCompanyName({ name: 'Example Company' })).toBe('Example Company');
    expect(getCommitteeCompanyName(undefined)).toBe('');
  });

  it('meets a company requirement with a full company or an explicit none, never with a blank', () => {
    expect(committeeCompanyRequirementMet(NO_COMPANY_ORGANIZATION)).toBe(true);
    expect(committeeCompanyRequirementMet({ name: 'Example Company', website: 'https://company.example' })).toBe(true);
    expect(committeeCompanyRequirementMet({ name: 'Example Company' })).toBe(false);
    expect(committeeCompanyRequirementMet(null)).toBe(false);
  });
});

describe('committeeOrganizationFormComplete', () => {
  it('returns false when name or https website is missing', () => {
    expect(committeeOrganizationFormComplete({ organization: '', organization_url: '' })).toBe(false);
    expect(committeeOrganizationFormComplete({ organization: 'Acme', organization_url: '' })).toBe(false);
    expect(committeeOrganizationFormComplete({ organization: '', organization_url: 'https://acme.example' })).toBe(false);
  });

  it('returns true only for name plus https website', () => {
    expect(
      committeeOrganizationFormComplete({
        organization: 'Acme Corp',
        organization_url: 'https://acme.example',
      })
    ).toBe(true);
  });

  it('rejects non-https or malformed URLs', () => {
    expect(
      committeeOrganizationFormComplete({
        organization: 'Acme Corp',
        organization_url: 'http://acme.example',
      })
    ).toBe(false);
    expect(
      committeeOrganizationFormComplete({
        organization: 'Acme Corp',
        organization_url: 'not-a-url',
      })
    ).toBe(false);
  });
});

describe('buildInvitationSubtext', () => {
  it('returns "You\'ve been invited" with no inviter and no expiry', () => {
    expect(buildInvitationSubtext(invitation())).toBe("You've been invited");
  });

  it('names the inviter when present', () => {
    expect(buildInvitationSubtext(invitation({ inviter_name: 'Nirav Patel' }))).toBe('Nirav Patel invited you');
  });

  it('appends the formatted expiry only when both the expiry and a formatted string are supplied', () => {
    expect(buildInvitationSubtext(invitation({ expires_at: '2026-06-20T00:00:00Z' }), 'Jun 20, 2026')).toBe("You've been invited · expires Jun 20, 2026");
  });

  it('does not append an expiry when the invite has no expires_at, even if a date string is passed', () => {
    expect(buildInvitationSubtext(invitation(), 'Jun 20, 2026')).toBe("You've been invited");
  });

  it('falls back to base copy when the expiry is set but formatting produced nothing', () => {
    expect(buildInvitationSubtext(invitation({ expires_at: '2026-06-20T00:00:00Z' }), null)).toBe("You've been invited");
  });
});

describe('findPendingInvitationForCommittee', () => {
  const invites = [invitation({ uid: 'i1', committee_uid: 'c1' }), invitation({ uid: 'i2', committee_uid: 'c2' })];

  it('returns the unresolved invite matching the committee UID', () => {
    expect(findPendingInvitationForCommittee(invites, new Set(), 'c2')?.uid).toBe('i2');
  });

  it('returns null when no invite matches the committee', () => {
    expect(findPendingInvitationForCommittee(invites, new Set(), 'c3')).toBeNull();
  });

  it('returns null when the committee UID is missing', () => {
    expect(findPendingInvitationForCommittee(invites, new Set(), null)).toBeNull();
    expect(findPendingInvitationForCommittee(invites, new Set(), undefined)).toBeNull();
  });

  it('matches a vanity sso_group_name slug case-insensitively (GH-2072)', () => {
    const invites = [invitation({ uid: 'i1', committee_uid: 'c1', sso_group_name: 'cncf-toc' })];
    expect(findPendingInvitationForCommittee(invites, new Set(), 'CNCF-TOC')?.uid).toBe('i1');
  });

  it('does not match a slug against a different committee', () => {
    const invites = [invitation({ uid: 'i1', committee_uid: 'c1', sso_group_name: 'cncf-toc' })];
    expect(findPendingInvitationForCommittee(invites, new Set(), 'other-group')).toBeNull();
  });
});

describe('currentEmployerFromWorkExperiences', () => {
  it('returns null for an empty array', () => {
    expect(currentEmployerFromWorkExperiences([])).toBeNull();
  });

  it('prefers the entry without an endDate (current job)', () => {
    const result = currentEmployerFromWorkExperiences([
      workExperience({ organization: 'Old Corp', organizationId: 'org-old', startDate: 'Jan 2020', endDate: 'Dec 2022' }),
      workExperience({ organization: 'Current Corp', organizationId: 'org-cur', startDate: 'Jan 2023' }),
      workExperience({ organization: 'Older Corp', organizationId: 'org-older', startDate: 'Jan 2018', endDate: 'Dec 2019' }),
    ]);
    expect(result).toEqual({ name: 'Current Corp', id: 'org-cur' });
  });

  it('picks the first entry without endDate when multiple are current', () => {
    const result = currentEmployerFromWorkExperiences([
      workExperience({ organization: 'Corp A', organizationId: 'a', startDate: 'Jan 2021' }),
      workExperience({ organization: 'Corp B', organizationId: 'b', startDate: 'Jan 2022' }),
    ]);
    expect(result?.name).toBe('Corp A');
  });

  it('falls back to the most recent by startDate when all entries have endDates', () => {
    const result = currentEmployerFromWorkExperiences([
      workExperience({ organization: 'Older Corp', organizationId: 'org-older', startDate: 'Mar 2019', endDate: 'Dec 2020' }),
      workExperience({ organization: 'Newest Corp', organizationId: 'org-new', startDate: 'Jan 2023', endDate: 'Jun 2024' }),
      workExperience({ organization: 'Middle Corp', organizationId: 'org-mid', startDate: 'Jan 2021', endDate: 'Dec 2022' }),
    ]);
    expect(result).toEqual({ name: 'Newest Corp', id: 'org-new' });
  });

  it('handles a missing organizationId by returning id: null', () => {
    const result = currentEmployerFromWorkExperiences([workExperience({ organization: 'No ID Corp', organizationId: undefined, startDate: 'Jan 2023' })]);
    expect(result).toEqual({ name: 'No ID Corp', id: null });
  });

  it('correctly orders months within the same year (Dec > Jan)', () => {
    const result = currentEmployerFromWorkExperiences([
      workExperience({ organization: 'Jan Corp', organizationId: 'jan', startDate: 'Jan 2023', endDate: 'Feb 2023' }),
      workExperience({ organization: 'Dec Corp', organizationId: 'dec', startDate: 'Dec 2023', endDate: 'Jan 2024' }),
    ]);
    expect(result?.name).toBe('Dec Corp');
  });

  it('handles an invalid startDate without throwing (treats as ordinal 0)', () => {
    expect(() =>
      currentEmployerFromWorkExperiences([workExperience({ organization: 'Corp', organizationId: undefined, startDate: 'invalid', endDate: 'Dec 2020' })])
    ).not.toThrow();
  });
});

describe('formatInviteExpiry', () => {
  it('returns null for missing values', () => {
    expect(formatInviteExpiry(null)).toBeNull();
    expect(formatInviteExpiry(undefined)).toBeNull();
    expect(formatInviteExpiry('')).toBeNull();
  });

  it('returns null for an unparseable timestamp (no "Invalid Date")', () => {
    expect(formatInviteExpiry('not-a-date')).toBeNull();
  });

  it('formats a valid RFC3339 timestamp as a human-readable date', () => {
    const formatted = formatInviteExpiry('2026-06-20T12:00:00Z');
    expect(formatted).not.toBeNull();
    expect(formatted).not.toContain('T');
    expect(formatted).not.toContain('Invalid');
    expect(formatted).toMatch(/2026/);
  });
});

describe('isInviteExpired', () => {
  const now = new Date('2026-06-20T12:00:00Z');

  it('is expired once the expiry is in the past', () => {
    expect(isInviteExpired('2026-06-20T11:59:59Z', now)).toBe(true);
    expect(isInviteExpired('2026-05-01T00:00:00Z', now)).toBe(true);
  });

  it('is not expired while the expiry is in the future', () => {
    expect(isInviteExpired('2026-06-20T12:00:01Z', now)).toBe(false);
    expect(isInviteExpired('2026-07-20T12:00:00Z', now)).toBe(false);
  });

  it('is not expired at the exact expiry instant', () => {
    expect(isInviteExpired('2026-06-20T12:00:00Z', now)).toBe(false);
  });

  it('never treats a record with no expiry as expired (legacy records never expire)', () => {
    expect(isInviteExpired(null, now)).toBe(false);
    expect(isInviteExpired(undefined, now)).toBe(false);
    expect(isInviteExpired('', now)).toBe(false);
  });

  it('never treats an unparseable expiry as expired', () => {
    expect(isInviteExpired('not-a-date', now)).toBe(false);
  });

  it('defaults to the current time', () => {
    expect(isInviteExpired(new Date(Date.now() - 60_000).toISOString())).toBe(true);
    expect(isInviteExpired(new Date(Date.now() + 60_000).toISOString())).toBe(false);
  });
});
