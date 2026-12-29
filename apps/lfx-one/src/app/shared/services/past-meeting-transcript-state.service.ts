// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Injectable, signal } from '@angular/core';
import { PastMeetingTranscriptChange } from '@lfx-one/shared/interfaces';

/**
 * Past meeting transcripts deleted or restored in this session, by past meeting resource id.
 * @description `MeetingService` records every successful delete and restore here, so each past meeting row agrees
 * whichever surface made the change, while cached feeds and the search index still lag.
 */
@Injectable({ providedIn: 'root' })
export class PastMeetingTranscriptStateService {
  private readonly changes = signal<ReadonlyMap<string, PastMeetingTranscriptChange>>(new Map());

  /** The last change made to the transcript this session, if any; reads a signal, so templates and computeds track it. */
  public changeOf(pastMeetingUid: string): PastMeetingTranscriptChange | undefined {
    return this.changes().get(pastMeetingUid);
  }

  public record(pastMeetingUid: string, change: PastMeetingTranscriptChange): void {
    this.changes.update((changes) => new Map(changes).set(pastMeetingUid, change));
  }
}
