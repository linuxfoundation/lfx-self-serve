// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { inject, Provider, Signal } from '@angular/core';
import {
  Meeting,
  MeetingDetailsDrawerData,
  MeetingDetailsTab,
  MeetingHomeRow,
  MeetingOccurrence,
  PastMeetingArtifactKind,
  PastMeetingSummary,
} from '@lfx-one/shared/interfaces';

import { MeetingsHomeStore } from '../../services/meetings-home.store';

/**
 * What the host of the meeting details hands them: the row to show, its clock and list, and how to show another row.
 * @description The drawer provides it from the meetings home page; a page can provide its own.
 */
export abstract class MeetingDetailsSource {
  /** The row the details open on. */
  public abstract readonly row: MeetingHomeRow;
  public abstract readonly tab: MeetingDetailsTab;
  /** The host's clock; the details also keep their own. */
  public abstract readonly now: Signal<Date>;
  /** The host's upcoming rows, which carry the viewer's saved answers; empty when the host lists none. */
  public abstract readonly upcomingRows: Signal<MeetingHomeRow[]>;
  /** The dialog the details live in, closed by flows that leave them; null when they are not in one. */
  public abstract readonly hostRef: DialogRef | null;
  /** Opens the subscription to the meeting's project calendar; the drawer offers none. */
  public readonly subscribeToCalendar?: (meeting: Meeting) => void;
  /** Moves on from a date just cancelled; the drawer closes instead. */
  public readonly occurrenceCancelled?: (meeting: Meeting, occurrence: MeetingOccurrence) => void;
  /** Leaves a meeting just deleted; the drawer closes instead. */
  public readonly meetingDeleted?: () => void;
  /** True once, when Join may open Zoom by itself as the page loads; the drawer never does. */
  public readonly claimJoinOnLoad?: () => boolean;
  /** False when the host knows the viewer lacks full access, such as a passcode guest; the details then show no agenda or tools. */
  public readonly fullAccess?: boolean;
  /** Takes guest details in place to join with another email address; the drawer links to the meeting page instead. */
  public readonly guestJoinInPlace?: boolean;
  /**
   * True when the row's meeting is the public past-meeting detail for the row's own date, as on the meeting page (#6979).
   * @description Its counts then stand for that read even when it withholds the hosts, so the details do not read it again.
   */
  public readonly pastDetailSupplied?: boolean;
  /** The server's answer to whether the join window is open, for a passcode guest's copy, which has no start time. */
  public readonly canJoin?: Signal<boolean>;
  /** Marks the viewer invited in the host's list after a self-add there, until its feed lists the new registration. */
  public readonly markSelfInvited?: (meetingId: string, registrantUids: readonly string[]) => void;
  /** A confirmed self-invite awaiting the host's feed; [] is a successful add without a returned UID. */
  public readonly selfInviteOf?: (meetingId: string) => readonly string[] | undefined;
  /** Refreshes unindexed self-invites and restarts the host's bounded confirmation reads. */
  public readonly retrySelfInvites?: () => void;
  /** Mirrors an artifact deletion into the host's list; the standalone page has none. */
  public readonly applyArtifactDeleted?: (key: string, kind: PastMeetingArtifactKind) => void;
  /** Mirrors an artifact restore into the host's list; the standalone page has none. */
  public readonly applyArtifactRestored?: (key: string, kind: PastMeetingArtifactKind) => void;
  /** Artifacts of past meeting `key` restored this session in the host's list, before the index drops their tombstones. */
  public readonly restoredArtifactsOf?: (key: string) => ReadonlySet<PastMeetingArtifactKind> | undefined;
  /** Artifacts of past meeting `key` deleted this session in the host's list, before the index has the tombstones. */
  public readonly deletedArtifactsOf?: (key: string) => ReadonlySet<PastMeetingArtifactKind> | undefined;
  /** Shows another row, such as an upcoming date picked from a past one. */
  public abstract open(row: MeetingHomeRow): void;
  /** Mirrors a summary edit into the host's list. */
  public abstract applySummaryChange(key: string, summary: PastMeetingSummary): void;
}

/** The drawer's source: its dialog data and the meetings home page's store. */
export function provideMeetingDetailsDrawerSource(): Provider {
  return {
    provide: MeetingDetailsSource,
    useFactory: (): MeetingDetailsSource => {
      const data = inject<MeetingDetailsDrawerData>(DIALOG_DATA);
      const store = data.injector.get(MeetingsHomeStore);
      return {
        row: data.row,
        tab: data.tab,
        now: store.now,
        upcomingRows: store.upcomingRows,
        hostRef: inject(DialogRef),
        open: data.open,
        applySummaryChange: (key, summary) => store.applySummaryChange(key, summary),
        applyArtifactDeleted: (key, kind) => store.applyArtifactDeleted(key, kind),
        deletedArtifactsOf: (key) => store.deletedArtifacts().get(key),
        applyArtifactRestored: (key, kind) => store.applyArtifactRestored(key, kind),
        restoredArtifactsOf: (key) => store.restoredArtifacts().get(key),
        markSelfInvited: (meetingId, registrantUids) => store.markSelfInvited(meetingId, registrantUids),
        selfInviteOf: (meetingId) => store.selfInviteOf(meetingId),
        retrySelfInvites: () => store.retrySelfInvites(),
      };
    },
  };
}
