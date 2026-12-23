// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Injectable } from '@angular/core';
import { PastMeeting } from '@lfx-one/shared/interfaces';
import { Observable, of } from 'rxjs';

import { CommitteeMeetingsHomeFeed } from '../group-meeting-spotlight/committee-meetings-home.feed';

/**
 * One group's meetings for its Meetings tab list: upcoming as the Activity cards read them, plus paged past meetings.
 * @description Search and the meeting type filter go to the server for past pages, as on a project's Meetings page.
 */
@Injectable()
export class CommitteeMeetingsListFeed extends CommitteeMeetingsHomeFeed {
  public override readonly pagedPast: boolean = true;
  public override readonly lastMeetingCard: boolean = false;

  // The tab has no Last meeting card.
  public override latestPast(): Observable<PastMeeting[]> {
    return of([]);
  }
}
