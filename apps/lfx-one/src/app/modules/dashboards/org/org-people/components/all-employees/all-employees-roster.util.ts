// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_PEOPLE_UNKNOWN_MEMBER_NAME } from '@lfx-one/shared/constants';
import type { OrgAllEmployeeRow } from '@lfx-one/shared/interfaces';

/** Which rows the selected employment view lists. */
export interface AllEmployeeRosterView {
  showCurrent: boolean;
  showFormer: boolean;
  showUnclassified: boolean;
}

/** A row's identity: its person key, prefixed with its organization when it carries one (a family roll-up lists a person once per company). */
export function allEmployeeRowKey(row: Pick<OrgAllEmployeeRow, 'personKey' | 'organization'>): string {
  return row.organization ? `${row.organization.accountId}:${row.personKey}` : row.personKey;
}

/**
 * Key-contact roles as a guaranteed array.
 *
 * The field is required on the wire, but a rolling deploy serves this bundle against pods that
 * predate it, and requests are not sticky (charts/lfx-self-serve/values.yaml). A row from an older
 * pod arrives without the field, and every reader here goes straight for `.length` — so the whole
 * All Employees table would fail to render for the length of each rollout. Normalising once, here,
 * means the view model's own field is safe and nothing downstream has to remember this.
 */
export function allEmployeeKeyContactRoles(row: OrgAllEmployeeRow): string[] {
  return (row.keyContactRoles as string[] | undefined) ?? [];
}

/**
 * Current and off-roster rows for the selected view, reconciled by LF username in every view. The off-roster read
 * carries former employees and people with code but no employment row (`isUnclassified`, lfx-self-serve#4730), who
 * are reconciled like former employees in every view but listed only under "All". Someone in the former roster can
 * also arrive from the live roster before the next warehouse build. A live row's username is only verified when
 * the row was created by a seat or an Org Lens access principal. The server merges seats, then key contacts,
 * then access, so the first source is the creating one. A row created by a key contact carries member-service's
 * resolution of the contact's address, which the server never joins on, even after a pending invite for that
 * address folds into it. Such rows are left alone here too. A key contact absorbed into a verified row is
 * joined through that row.
 * - With a live seat or key-contact role, they are current again: one row with the former row's warehouse
 *   activity plus the live sources, seats and access badge, untagged. A former name the warehouse could not
 *   supply (blank or the placeholder) and a missing title or photo are taken from the live row; an address never is.
 * - With only Org Lens access, they are still former (or unclassified): the off-roster row, carrying the access badge.
 *   The server tags such a live former row `isFormer`; an unclassified one is folded into its warehouse row (or the
 *   former row the server kept in its place, which carries its username), or left out when Exclude team members
 *   removed that row (`unclassifiedUsernames`), so neither is ever listed as current, whichever view is selected.
 * The two warehouse rosters are disjoint within a build but cached separately, so right after a build one can
 * be stale. Someone on both is treated as current (matched on person key or the stored username): under "All"
 * they are shown once, as the stored current row, and the Former view leaves them out.
 * The caller passes rows of one organization only, already checked against the selected account.
 */
export function reconcileAllEmployeeRows(
  liveRows: readonly OrgAllEmployeeRow[],
  formerRows: readonly OrgAllEmployeeRow[],
  unclassifiedUsernameList: readonly string[],
  view: AllEmployeeRosterView
): OrgAllEmployeeRow[] {
  const unclassifiedUsernames = new Set(unclassifiedUsernameList.map((username) => usernameKey(username)).filter((username) => !!username));
  // Usernames are matched case-insensitively, as the server merge does.
  const formerUsernames = new Set(formerRows.map((row) => usernameKey(row.lfUsername)).filter((username) => !!username));
  const storedKeys = new Set<string>();
  const liveRoles = new Map<string, OrgAllEmployeeRow>();
  const liveAccess = new Map<string, OrgAllEmployeeRow['accessBadge']>();
  const folded = new Set<OrgAllEmployeeRow>();
  for (const row of liveRows) {
    const [createdBy] = row.sources;
    if (createdBy === 'snowflake') {
      storedKeys.add(`key:${row.personKey}`);
      if (row.lfUsername) storedKeys.add(`username:${usernameKey(row.lfUsername)}`);
      continue;
    }
    const liveUsername = usernameKey(row.lfUsername);
    if (!liveUsername) continue;
    if (!formerUsernames.has(liveUsername)) {
      if (unclassifiedUsernames.has(liveUsername) && row.sources.every((source) => source === 'access')) folded.add(row);
      continue;
    }
    if (createdBy !== 'board' && createdBy !== 'committee' && createdBy !== 'access') continue;
    if (row.sources.some((source) => source === 'board' || source === 'committee' || source === 'keyContact')) {
      liveRoles.set(liveUsername, row);
    } else {
      liveAccess.set(liveUsername, row.accessBadge);
    }
    folded.add(row);
  }
  const shownFormerRows: OrgAllEmployeeRow[] = [];
  const rejoinedRows: OrgAllEmployeeRow[] = [];
  for (const row of formerRows) {
    const formerUsername = usernameKey(row.lfUsername);
    if (storedKeys.has(`key:${row.personKey}`) || (formerUsername && storedKeys.has(`username:${formerUsername}`))) continue;
    const role = formerUsername ? liveRoles.get(formerUsername) : undefined;
    const accessBadge = (formerUsername ? liveAccess.get(formerUsername) : undefined) ?? row.accessBadge;
    if (!role) {
      if (view.showUnclassified || !row.isUnclassified) shownFormerRows.push({ ...row, accessBadge });
      continue;
    }
    rejoinedRows.push({
      ...row,
      ...liveDisplayFields(row, role),
      isFormer: false,
      isUnclassified: false,
      sources: [...new Set([...row.sources, ...role.sources])],
      seatsCount: role.seatsCount,
      boardSeatsCount: role.boardSeatsCount,
      committeeSeatsCount: role.committeeSeatsCount,
      // The live row is the one carrying key-contact roles; the surviving former row comes from the
      // warehouse, which never has them. Without this a former employee who still holds a role reads
      // as '—' and sorts as zero.
      keyContactRoles: allEmployeeKeyContactRoles(role),
      accessBadge: role.accessBadge ?? accessBadge,
    });
  }
  const currentRows = view.showCurrent ? [...liveRows.filter((row) => !row.isFormer && !folded.has(row)), ...rejoinedRows] : [];
  return view.showFormer ? [...currentRows, ...shownFormerRows] : currentRows;
}

/**
 * A family roll-up's rows, reconciled within each organization only: the same person key or username at two companies
 * is two people's rows as far as matching goes, so a former row at one company never folds into a current row at another.
 * Each organization's off-roster usernames apply to its own rows.
 */
export function reconcileAllEmployeeRowsByCompany(
  liveRows: readonly OrgAllEmployeeRow[],
  formerRows: readonly OrgAllEmployeeRow[],
  unclassifiedUsernamesByAccount: Readonly<Record<string, readonly string[]>> | undefined,
  view: AllEmployeeRosterView
): OrgAllEmployeeRow[] {
  const accountIds = [...new Set([...liveRows, ...formerRows].map((row) => row.organization?.accountId ?? ''))];
  return accountIds.flatMap((accountId) =>
    reconcileAllEmployeeRows(
      liveRows.filter((row) => (row.organization?.accountId ?? '') === accountId),
      formerRows.filter((row) => (row.organization?.accountId ?? '') === accountId),
      unclassifiedUsernamesByAccount?.[accountId] ?? [],
      view
    )
  );
}

/** Username identity key, trimmed and lowercased like the server merge's; empty when there is none. */
function usernameKey(username: string | null | undefined): string {
  return (username ?? '').trim().toLowerCase();
}

/**
 * Display fields for a rejoined person: the former row's own values, filled from the live row where the warehouse had
 * none. The live row's name falls back to an address when the person has no name, so only a name built from its name
 * parts, or one that is not an address, replaces the former placeholder.
 */
function liveDisplayFields(
  former: OrgAllEmployeeRow,
  live: OrgAllEmployeeRow
): Pick<OrgAllEmployeeRow, 'name' | 'firstName' | 'lastName' | 'title' | 'avatarUrl'> {
  const formerName = former.name.trim();
  const liveName = [live.firstName, live.lastName].filter(Boolean).join(' ').trim() || (live.name.includes('@') ? '' : live.name.trim());
  const takeLiveName = (!formerName || formerName === ORG_PEOPLE_UNKNOWN_MEMBER_NAME) && !!liveName;
  return {
    name: takeLiveName ? liveName : former.name,
    firstName: takeLiveName ? live.firstName : former.firstName,
    lastName: takeLiveName ? live.lastName : former.lastName,
    title: former.title || live.title,
    avatarUrl: former.avatarUrl || live.avatarUrl,
  };
}
