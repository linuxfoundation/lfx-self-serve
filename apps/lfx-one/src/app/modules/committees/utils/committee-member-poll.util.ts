// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { CommitteeMember } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { catchError, exhaustMap, first, map, Observable, of, take, timer } from 'rxjs';

/**
 * Emits once, then completes, when the roster reaches `target` members or after 6 polls 400ms apart.
 * Absorbs the query-service indexing lag after a direct add, so the caller refreshes once the new rows are readable.
 */
export function waitForMemberCount(committeeService: CommitteeService, committeeUid: string, target: number): Observable<void> {
  return timer(400, 400).pipe(
    exhaustMap(() =>
      committeeService.getCommitteeMembers(committeeUid).pipe(
        catchError((error: unknown) => {
          console.error('Failed to poll committee members', { status: error instanceof HttpErrorResponse ? error.status : 0 });
          return of(null as CommitteeMember[] | null);
        })
      )
    ),
    take(6),
    first((members) => Array.isArray(members) && members.length >= target, null),
    map(() => undefined)
  );
}
