// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_PEOPLE_UNKNOWN_MEMBER_NAME } from '@lfx-one/shared/constants';
import type { OrgAllEmployeeRosterView, OrgAllEmployeeRow } from '@lfx-one/shared/interfaces';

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
 * - With a live seat, they are still former (lfx-self-serve#7061): employment is CDP's to state, so a seat held
 *   past the end of someone's employment does not put them back under "Current employees". One row, made of the
 *   former row's warehouse activity plus the live sources, seats and access badge, stays tagged `isFormer` so it
 *   lists under "All" and "Former employees" with its governance roles. A former name the warehouse could not
 *   supply (blank or the placeholder) and a missing title or photo are taken from the live row; an address never is.
 * - With a live key-contact role, they are current again: a role on a currently active membership is the one live
 *   source that still asserts employment. One row, untagged, as above.
 * - With only Org Lens access, they are still former (or unclassified): the off-roster row, carrying the access badge.
 *   The server tags such a live former row `isFormer`; an unclassified one is folded into its warehouse row (or the
 *   former row the server kept in its place, which carries its username), or left out when Exclude team members
 *   removed that row (`unclassifiedUsernames`), so neither is ever listed as current, whichever view is selected.
 * - A row the server tagged `isFormer` with no off-roster row behind it (a former employee whose only code predates
 *   the former read's range, or who has none at all) is listed once, as former, from the live row itself: its seats
 *   are the whole record, and dropping it from every view would hide a governance role, not just an employment one.
 * The two warehouse rosters are disjoint within a build but cached separately, so right after a build one can
 * be stale. Someone on both is treated as current (matched on person key or the stored username): under "All"
 * they are shown once, as the stored current row, and the Former view leaves them out.
 */
export function reconcileAllEmployeeRows(
  liveRows: readonly OrgAllEmployeeRow[],
  formerRows: readonly OrgAllEmployeeRow[],
  unclassifiedUsernameList: readonly string[],
  view: OrgAllEmployeeRosterView
): OrgAllEmployeeRow[] {
  const unclassifiedUsernames = new Set(unclassifiedUsernameList.map((username) => usernameKey(username)).filter((username) => !!username));
  // Usernames are matched case-insensitively, as the server merge does.
  const formerUsernames = new Set(formerRows.map((row) => usernameKey(row.lfUsername)).filter((username) => !!username));
  const storedKeys = new Set<string>();
  const liveRoles = new Map<string, OrgAllEmployeeRow>();
  const liveAccess = new Map<string, OrgAllEmployeeRow['accessBadge']>();
  const taggedAccessRows = new Map<string, OrgAllEmployeeRow>();
  const folded = new Set<OrgAllEmployeeRow>();
  const shownFormerRows: OrgAllEmployeeRow[] = [];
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
      if (row.isFormer) {
        shownFormerRows.push(row);
        continue;
      }
      if (unclassifiedUsernames.has(liveUsername) && row.sources.every((source) => source === 'access')) folded.add(row);
      continue;
    }
    if (createdBy !== 'board' && createdBy !== 'committee' && createdBy !== 'access') continue;
    if (row.sources.some((source) => source === 'board' || source === 'committee' || source === 'keyContact')) {
      liveRoles.set(liveUsername, row);
    } else {
      liveAccess.set(liveUsername, row.accessBadge);
      // An access-only former employee has no role to merge into; a matching unclassified off-roster row still
      // needs the server's tag, so keep the row for the former loop (lfx-self-serve#7061).
      if (row.isFormer) taggedAccessRows.set(liveUsername, row);
    }
    folded.add(row);
  }
  const rejoinedRows: OrgAllEmployeeRow[] = [];
  for (const row of formerRows) {
    const formerUsername = usernameKey(row.lfUsername);
    if (storedKeys.has(`key:${row.personKey}`) || (formerUsername && storedKeys.has(`username:${formerUsername}`))) continue;
    const role = formerUsername ? liveRoles.get(formerUsername) : undefined;
    const accessBadge = (formerUsername ? liveAccess.get(formerUsername) : undefined) ?? row.accessBadge;
    if (!role) {
      const taggedAccess = row.isUnclassified && formerUsername ? taggedAccessRows.get(formerUsername) : undefined;
      if (!taggedAccess) {
        if (view.showUnclassified || !row.isUnclassified) shownFormerRows.push({ ...row, accessBadge });
        continue;
      }
      // The server tagged this access-only live row former, while the off-roster row for the same person has no
      // employment record (unclassified). Keep the tag: the warehouse activity and badge stay, the unclassified
      // flag clears, and the person lists under Former and All instead of dropping out of both.
      shownFormerRows.push({
        ...row,
        ...liveDisplayFields(row, taggedAccess),
        isFormer: true,
        isUnclassified: false,
        sources: [...new Set([...row.sources, ...taggedAccess.sources])],
        accessBadge: taggedAccess.accessBadge ?? accessBadge,
      });
      continue;
    }
    const merged: OrgAllEmployeeRow = {
      ...row,
      ...liveDisplayFields(row, role),
      // A live seat carries the person's governance roles, not their employment (lfx-self-serve#7061): only a
      // key-contact role on a currently active membership makes a former employee current again. Either side can
      // carry the former signal — the off-roster row (warehouse former) or the live row (the server tagged it from
      // the code-free former set) — so neither is dropped when the other has none, as an off-roster row with no
      // employment record does.
      isFormer: role.sources.includes('keyContact') ? false : row.isFormer === true || role.isFormer === true,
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
    };
    if (merged.isFormer) {
      shownFormerRows.push(merged);
    } else {
      rejoinedRows.push(merged);
    }
  }
  const currentRows = view.showCurrent ? [...liveRows.filter((row) => !row.isFormer && !folded.has(row)), ...rejoinedRows] : [];
  return view.showFormer ? [...currentRows, ...shownFormerRows] : currentRows;
}

export function reconcileAllEmployeeRowsByCompany(
  liveRows: readonly OrgAllEmployeeRow[],
  formerRows: readonly OrgAllEmployeeRow[],
  unclassifiedUsernamesByAccount: Readonly<Record<string, readonly string[]>> | undefined,
  view: OrgAllEmployeeRosterView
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
