// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NO_COMPANY_LABEL } from '../constants/committees.constants';
import { FORMATION_NO_COMPANY_NAMES } from '../constants/formation-companies.constants';
import { PENDING_ACTION_BUTTON_ICON, PENDING_ACTION_SEVERITY } from '../constants/pending-action.constants';
import { PendingActionItem } from '../interfaces/components.interface';
import type { CommitteeOrganizationFormValue, CommitteeOrganizationReference, PendingInvitation } from '../interfaces/committee.interface';
import type { WorkExperienceEntry } from '../interfaces/profile.interface';
import { committeeRouteIdMatches } from './committee.utils';
import { isPlaceholderAccountId, normalizeCompanyName } from './formation-companies.utils';

/**
 * Returns true when a committee requires organization on invite create/accept.
 */
export function committeeRequiresOrganization(flags: { enable_voting?: boolean; business_email_required?: boolean }): boolean {
  return !!flags.enable_voting || !!flags.business_email_required;
}

/**
 * Picks the current employer from a CDP work-experience array.
 * Prefers an entry without an endDate; falls back to the most recent by startDate.
 * Returns null when the array is empty.
 *
 * startDate is formatted as "MMM YYYY" by the BFF — parsed deterministically to
 * avoid relying on new Date() with non-ISO strings, which is unreliable in Safari.
 */
export function currentEmployerFromWorkExperiences(experiences: WorkExperienceEntry[]): CommitteeOrganizationReference | null {
  if (!experiences.length) return null;
  const current = experiences.find((e) => !e.endDate) ?? [...experiences].sort((a, b) => monthYearToOrdinal(b.startDate) - monthYearToOrdinal(a.startDate))[0];
  return { name: current.organization, id: current.organizationId ?? null };
}

/** Orders the BFF's "MMM YYYY" work-history dates; 0 when the year cannot be read. */
export function monthYearToOrdinal(monthYear: string): number {
  const MONTHS: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
  const [mon, yr] = monthYear.split(' ');
  const month = MONTHS[mon] ?? 0;
  const year = parseInt(yr, 10);
  return isNaN(year) ? 0 : year * 12 + month;
}

/**
 * Resolves whether an invitation accept flow must collect organization.
 *
 * Precedence (highest first):
 * 1. `organization_required` — authoritative field on the invite itself (committee-service ≥ v1.1).
 *    Preferred because it is access-safe: the invitee can read their own invite without being a
 *    committee viewer, whereas the committee/settings endpoints fail the access check for non-members.
 * 2. `inviteRequiresOrganization` — precomputed flag carried through the accept context.
 * 3. `enable_voting` / `business_email_required` — legacy enriched flags; fail-closed to `true`
 *    when both are undefined (unknown committee settings).
 */
export function invitationRequiresOrganization(flags: {
  organization_required?: boolean | null;
  enable_voting?: boolean;
  business_email_required?: boolean;
  inviteRequiresOrganization?: boolean;
}): boolean {
  if (flags.organization_required != null) {
    return flags.organization_required;
  }
  if (flags.inviteRequiresOrganization !== undefined) {
    return flags.inviteRequiresOrganization;
  }
  const { enable_voting, business_email_required } = flags;
  if (enable_voting === undefined && business_email_required === undefined) {
    return true;
  }
  return committeeRequiresOrganization(flags);
}

/**
 * Maps organization form controls to the committee-service organization payload.
 * id is always null — organization_id holds the CDP UUID which committee-service
 * must never receive (v1-sync-helper rejects non-SFID IDs).
 */
export function buildCommitteeOrganizationPayload(
  formValue: Pick<CommitteeOrganizationFormValue, 'organization' | 'organization_url' | 'organization_id'>
): CommitteeOrganizationReference | null {
  const name = formValue.organization?.trim() || null;
  const website = formValue.organization_url?.trim() || null;

  if (name || website) {
    return { id: null, name, website };
  }
  return null;
}

/**
 * True when org form values include the name + https website pair committee-service accepts
 * on member create (organization_id is CDP-only and stripped by {@link buildCommitteeOrganizationPayload}).
 */
export function committeeOrganizationFormComplete(formValue: Pick<CommitteeOrganizationFormValue, 'organization' | 'organization_url'>): boolean {
  const name = formValue.organization?.trim() ?? '';
  if (!name) {
    return false;
  }
  const urlValue = formValue.organization_url?.trim() ?? '';
  if (!urlValue) {
    return false;
  }
  try {
    return new URL(urlValue).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Whether a member is explicitly recorded as having no company, as opposed to the company being unknown.
 * It is a "no account" name (see `FORMATION_NO_COMPANY_NAMES`) with no real account id, or any placeholder account id with
 * no name or the name "Individual". Any other name next to a placeholder id is still that company, just without a linked
 * account.
 */
export function isNoCompanyOrganization(organization: CommitteeOrganizationReference | null | undefined): boolean {
  const id = organization?.id?.trim();
  if (id && !isPlaceholderAccountId(id)) {
    return false;
  }
  const name = normalizeCompanyName(organization?.name);
  if (FORMATION_NO_COMPANY_NAMES.has(name)) {
    return true;
  }
  return !!id && (!name || name === NO_COMPANY_LABEL.toLowerCase());
}

/** The company to show for a member: its name, "Individual" when explicitly none, or `''` when unknown. */
export function getCommitteeCompanyName(organization: CommitteeOrganizationReference | null | undefined): string {
  return isNoCompanyOrganization(organization) ? NO_COMPANY_LABEL : (organization?.name ?? '');
}

/** A person's company outside groups (meeting guests, mailing list subscribers), or null when it is missing or the "no company" marker. */
export function getPersonCompanyName(companyName: string | null | undefined): string | null {
  return isNoCompanyOrganization({ name: companyName ?? '' }) ? null : companyName || null;
}

/** Whether a member's company satisfies a group that requires one: a name and https website, or explicitly no company. */
export function committeeCompanyRequirementMet(organization: CommitteeOrganizationReference | null | undefined): boolean {
  return (
    isNoCompanyOrganization(organization) ||
    committeeOrganizationFormComplete({ organization: organization?.name ?? '', organization_url: organization?.website ?? '' })
  );
}

/**
 * Formats an invite expiry (RFC3339) into a short display string (e.g. "Jun 20, 2026"), or null when
 * the value is missing or not a parseable date. Guarding the parse keeps a malformed upstream
 * timestamp from surfacing "Invalid Date" in the UI — callers fall back to no-expiry copy on null.
 */
export function formatInviteExpiry(expiresAt: string | null | undefined): string | null {
  if (!expiresAt) {
    return null;
  }
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Whether an invite's link has expired, judged by its `expires_at` (RFC3339) against `now`.
 *
 * A missing or unparseable `expires_at` is never expired: committee-service does not stamp an expiry
 * on invites created before that field existed, and treats those records as never expiring, so the
 * UI must not offer a resend for them. An expiry exactly equal to `now` is not yet expired.
 */
export function isInviteExpired(expiresAt: string | null | undefined, now: Date = new Date()): boolean {
  if (!expiresAt) {
    return false;
  }
  const expiry = new Date(expiresAt);
  if (Number.isNaN(expiry.getTime())) {
    return false;
  }
  return expiry.getTime() < now.getTime();
}

/**
 * Pure mapping from enriched pending committee invitations to dashboard pending-action rows.
 *
 * Extracted from the server aggregator so the row shape — the copy fallback, the accept/decline
 * identifiers, and the per-type tag tone — is unit-testable without standing up the Express stack.
 * The inviter name and expiry are populated by committee-service (which persists the inviter and a
 * `created_at + 30 days` expiry on the invite); they're absent only on legacy records or before that
 * upstream change is deployed. When either is missing the title degrades to "You've been invited to
 * {Group}" and no `date` is set, so the row never depends on email dispatch (the LFXV2-2117 fallback
 * requirement). When an expiry IS present it's formatted for display (`PendingActionItem.date` is a
 * human-readable string, not a raw ISO timestamp).
 */
export function buildInvitationActions(invitations: PendingInvitation[]): PendingActionItem[] {
  return invitations.map((invitation) => {
    const expiry = formatInviteExpiry(invitation.expires_at);
    // Build the title and its prefix from the same inputs so the UI can link just the group name
    // without runtime string-splitting (`text` = `${prefix}${committee_name}`).
    const titlePrefix = invitation.inviter_name ? `${invitation.inviter_name} invited you to ` : `You've been invited to `;
    const inviteRequiresOrganization = invitationRequiresOrganization(invitation);
    return {
      type: 'Invitation',
      badge: invitation.project_name || invitation.committee_name,
      text: `${titlePrefix}${invitation.committee_name}`,
      inviteTitlePrefix: titlePrefix,
      icon: PENDING_ACTION_BUTTON_ICON.Invitation,
      severity: PENDING_ACTION_SEVERITY.Invitation,
      buttonText: 'Accept',
      inviteUid: invitation.uid,
      committeeUid: invitation.committee_uid,
      inviteGroupName: invitation.committee_name,
      inviteProjectSlug: invitation.project_slug ?? null,
      inviteIsFoundation: invitation.is_foundation ?? null,
      inviteOrganization: invitation.organization ?? null,
      inviteRequiresOrganization,
      ...(expiry ? { date: expiry } : {}),
    };
  });
}

/**
 * Finds the current user's unresolved pending invitation for a specific committee, or null.
 *
 * Shared by the group-detail invite banner: it matches the shared invitation cache against the
 * committee being viewed, excluding any invite already accepted/declined this session (so the banner
 * disappears the moment the user acts, in sync with the other surfaces). `committeeId` may be a UID
 * or a vanity `sso_group_name` slug (GH-2072). Returns null when there is no committee id or no
 * matching pending invite.
 */
export function findPendingInvitationForCommittee(
  invitations: PendingInvitation[],
  resolvedUids: ReadonlySet<string>,
  committeeId: string | null | undefined
): PendingInvitation | null {
  if (!committeeId) {
    return null;
  }
  return (
    invitations.find(
      (invite) => !resolvedUids.has(invite.uid) && committeeRouteIdMatches(committeeId, { uid: invite.committee_uid, sso_group_name: invite.sso_group_name })
    ) ?? null
  );
}

/**
 * Pure builder for the secondary line on a pending-invitation row.
 *
 * Base copy is "{inviter_name} invited you" when an inviter name is present (committee-service now
 * populates it; absent only on legacy records), otherwise "You've been invited". When the invite
 * carries an expiry, " · expires {formattedExpiry}" is
 * appended — the caller passes the already-formatted date string (e.g. via {@link formatInviteExpiry})
 * so this stays framework-free and testable.
 */
export function buildInvitationSubtext(invitation: PendingInvitation, formattedExpiry?: string | null): string {
  const base = invitation.inviter_name ? `${invitation.inviter_name} invited you` : `You've been invited`;
  if (!invitation.expires_at || !formattedExpiry) {
    return base;
  }
  return `${base} · expires ${formattedExpiry}`;
}
