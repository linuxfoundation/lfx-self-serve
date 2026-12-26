// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ACCESS_CHECK_BATCH_SIZE, FORMATION_TEAM_NAME, FORMATION_TEAM_ROSTER_CHECK_TIMEOUT_MS } from '@lfx-one/shared/constants';
import { NatsSubjects } from '@lfx-one/shared/enums';
import type { CommitteeMember } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { logger } from '../services/logger.service';
import type { NatsService } from '../services/nats.service';
import { stripAuthPrefix } from '../utils/auth-helper';

/**
 * Marks the roster members who are on the formation team and can manage the group, as `inherited_manager` (#7742).
 *
 * The team manages every group through a global grant (`team:formation` → project `owner` → committee `writer`), so its
 * members appear in neither the group's writers nor the project's. The HTTP `/access-check` only answers for the caller,
 * so this asks fga-sync's `lfx.access_check.request`, which answers for any user from the same store the gateway reads.
 *
 * Best effort: on any failure the roster is returned unmarked.
 */
export async function markFormationTeamManagers(
  req: Request,
  natsService: NatsService,
  committeeUid: string,
  members: CommitteeMember[]
): Promise<CommitteeMember[]> {
  const usernames = [...new Set(members.map(toPrincipal).filter((user): user is string => !!user))];
  if (usernames.length === 0) return members;

  try {
    const onTeam = await passingChecks(natsService, usernames, (user) => `team:${FORMATION_TEAM_NAME}#member@user:${user}`);
    const managers = new Set(await passingChecks(natsService, onTeam, (user) => `committee:${committeeUid}#writer@user:${user}`));
    return members.map((member) => (managers.has(toPrincipal(member) ?? '') ? { ...member, inherited_manager: true } : member));
  } catch (error) {
    logger.warning(req, 'mark_formation_team_managers', 'Formation team check failed; roster left unmarked', { committee_uid: committeeUid, err: error });
    return members;
  }
}

/** The member's OpenFGA user id; `null` for none, or one with whitespace, which would fail the whole batch. */
function toPrincipal(member: CommitteeMember): string | null {
  const username = member.username ? stripAuthPrefix(member.username) : '';
  return username && username.length <= 256 && !/\s/.test(username) ? username : null;
}

/** The users whose check line comes back `true`. Replies are unordered, so lines are matched by their text. */
async function passingChecks(natsService: NatsService, users: string[], toLine: (user: string) => string): Promise<string[]> {
  const codec = natsService.getCodec();
  const batches: string[][] = [];
  for (let i = 0; i < users.length; i += ACCESS_CHECK_BATCH_SIZE) {
    batches.push(users.slice(i, i + ACCESS_CHECK_BATCH_SIZE));
  }

  const results = await Promise.all(
    batches.map(async (batch) => {
      const response = await natsService.request(NatsSubjects.ACCESS_CHECK_REQUEST, codec.encode(batch.map(toLine).join('\n')), {
        timeout: FORMATION_TEAM_ROSTER_CHECK_TIMEOUT_MS,
      });
      const reply = codec.decode(response.data);
      // An error reply is plain text with no tab-separated results.
      if (!reply.includes('\t')) throw new Error(`Access check rejected: ${reply.slice(0, 100)}`);
      const allowed = new Set(
        reply
          .split('\n')
          .filter((line) => line.endsWith('\ttrue'))
          .map((line) => line.slice(0, line.indexOf('\t')))
      );
      return batch.filter((user) => allowed.has(toLine(user)));
    })
  );
  return results.flat();
}
