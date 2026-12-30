// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe, isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  PLATFORM_ID,
  Signal,
  signal,
  viewChild,
} from '@angular/core';
import { PastMeetingTranscriptStateService } from '@services/past-meeting-transcript-state.service';
import { Router } from '@angular/router';
import { MEETING_VISIBILITY_BG_CLASSES, RESTORED_RECORDING_PENDING_TOOLTIP } from '@lfx-one/shared/constants';
import { MeetingVisibilityKind } from '@lfx-one/shared/enums';
import {
  MeetingHomeAttendance,
  MeetingHomeRow,
  MeetingHomeRowLink,
  MeetingHomeRowProject,
  MeetingHomeRowType,
  MeetingHomeSummaryChange,
  MeetingVisibilityInfo,
  PastMeeting,
  PastMeetingArtifactKind,
  PastMeetingSummary,
} from '@lfx-one/shared/interfaces';
import {
  formatMeetingWhen,
  getMeetingGroupNames,
  getMeetingHomeAttendance,
  getMeetingHomeRowLink,
  getMeetingHomeRowProject,
  getMeetingHomeRowType,
  getMeetingRecurrenceTooltip,
  getMeetingVisibilityBadges,
  getPastMeetingArtifactDeletedTooltip,
  getPastMeetingSummaryContent,
  isPastMeetingArtifactDeleted,
  isPastMeetingSummaryAwaitingApproval,
} from '@lfx-one/shared/utils';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuSeparatorComponent } from '@shared/uikit/menu/menu-separator.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UiSplitButtonComponent } from '@shared/uikit/split-button/split-button.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';

import { MeetingArtifactDeleteService } from '../../services/meeting-artifact-delete.service';
import { MeetingArtifactRestoreService } from '../../services/meeting-artifact-restore.service';
import { MeetingsHomeDetailsService } from '../../services/meetings-home-details.service';
import { MeetingsHomeDialogsService } from '../../services/meetings-home-dialogs.service';
import { MeetingsHomeStore } from '../../services/meetings-home.store';
import { MeetingHomeAttendanceComponent } from '../meeting-home-attendance/meeting-home-attendance.component';
import { MeetingProjectLogoComponent } from '../meeting-project-logo/meeting-project-logo.component';

/**
 * Last meeting card of the meetings home right column: the viewer's most recent past meeting with its recording, AI summary and transcript.
 * @description Each button shows only once its artifact has loaded and exists; a failed lookup hides it. Recording opens
 * in a new tab and its split half copies the link; AI Summary opens the meetings home dialog. A deleted recording or summary keeps a
 * disabled, struck-through button, and the organizer's Recording menu then offers the restore; a deleted transcript's button goes.
 */
@Component({
  selector: 'lfx-last-meeting-card',
  imports: [
    DatePipe,
    MeetingHomeAttendanceComponent,
    MeetingProjectLogoComponent,
    UiBadgeComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiMenuComponent,
    UiMenuItemComponent,
    UiMenuSeparatorComponent,
    UiSkeletonComponent,
    UiSplitButtonComponent,
    UiTooltipDirective,
  ],
  templateUrl: './last-meeting-card.component.html',
  styleUrl: './last-meeting-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Fills a stretched grid cell, so the folded cards keep equal heights.
  host: { class: 'flex flex-auto flex-col [&>*]:flex-auto' },
})
export class LastMeetingCardComponent {
  private readonly router = inject(Router);
  private readonly transcriptState = inject(PastMeetingTranscriptStateService);
  private readonly dialogs = inject(MeetingsHomeDialogsService);
  private readonly artifactDelete = inject(MeetingArtifactDeleteService);
  private readonly artifactRestore = inject(MeetingArtifactRestoreService);
  private readonly store = inject(MeetingsHomeStore, { optional: true });
  private readonly details = inject(MeetingsHomeDetailsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly projectNameElement = viewChild<ElementRef<HTMLElement>>('projectName');

  /** The last meeting; null when the viewer has none. */
  public readonly row = input.required<MeetingHomeRow | null>();
  public readonly loading = input<boolean>(false);
  /** Undefined while loading, null when there is none or the lookup failed. */
  public readonly summary = input<PastMeetingSummary | null | undefined>(undefined);
  public readonly recordingUrl = input<string | null | undefined>(undefined);
  /** The fetched recording is the organizer's tombstone, so it counts as deleted even when the row's feed flag is missing. */
  public readonly recordingTombstoned = input<boolean>(false);
  /** Leaves out the attendance block, as the group page does. */
  public readonly hideAttendance = input(false, { transform: booleanAttribute });
  /** The summary after an organizer edited or approved it in the dialog. */
  public readonly summaryChange = output<MeetingHomeSummaryChange>();

  protected readonly projectTruncated = signal(false);
  protected readonly link: Signal<MeetingHomeRowLink | null> = computed(() => {
    const row = this.row();
    return row ? getMeetingHomeRowLink(row, 'past') : null;
  });
  protected readonly visibilityBadges: Signal<MeetingVisibilityInfo[]> = computed(() => {
    const row = this.row();
    // Public needs no badge on the tile, as on the list rows.
    return row ? getMeetingVisibilityBadges(row.meeting).filter((badge) => badge.kind !== MeetingVisibilityKind.PUBLIC) : [];
  });
  protected readonly project: Signal<MeetingHomeRowProject | null> = computed(() => {
    const row = this.row();
    return row ? getMeetingHomeRowProject(row.meeting) : null;
  });
  protected readonly when: Signal<string> = this.initWhen();
  protected readonly recurrenceTooltip: Signal<string | null> = computed(() => {
    const row = this.row();
    return row ? getMeetingRecurrenceTooltip(row.meeting, row.occurrence) : null;
  });
  protected readonly groups: Signal<string[]> = computed(() => {
    const row = this.row();
    return row ? getMeetingGroupNames(row.meeting) : [];
  });
  protected readonly meetingType: Signal<MeetingHomeRowType | null> = computed(() => {
    const row = this.row();
    return row ? getMeetingHomeRowType(row.meeting) : null;
  });
  protected readonly attendance: Signal<MeetingHomeAttendance | null> = computed(() => {
    const row = this.row();
    return row && !this.hideAttendance() ? getMeetingHomeAttendance(row, true) : null;
  });
  /** Raw summary text the viewer may read; organizers also see one awaiting their approval. */
  protected readonly summaryContent: Signal<string | null> = this.initSummaryContent();
  /** Only organizers see a summary that still needs approval; tell them invitees don't yet. */
  protected readonly summaryAwaitingReview: Signal<boolean> = computed(() => !!this.summaryContent() && isPastMeetingSummaryAwaitingApproval(this.summary()));
  protected readonly visibilityBg = MEETING_VISIBILITY_BG_CLASSES;
  /** Only the organizer (write access) may delete; upstream enforces it too. */
  protected readonly organizer: Signal<boolean> = computed(() => this.row()?.meeting.organizer === true);
  protected readonly recordingDeleted: Signal<boolean> = computed(() => this.isDeleted('recording') || this.recordingTombstoned());
  /** True while the recording's restore runs. */
  protected readonly restoringRecording: Signal<boolean> = computed(() => {
    const row = this.row();
    return !!row && this.artifactRestore.isRestoring('recording', row.key);
  });

  protected readonly summaryDeleted: Signal<boolean> = computed(() => this.isDeleted('summary') || isPastMeetingArtifactDeleted(this.summary()));
  protected readonly shownRecordingUrl: Signal<string | null> = computed(() => (this.recordingDeleted() ? null : (this.recordingUrl() ?? null)));
  /** The recording was restored this session and its link is not back yet: a disabled button stands in for it. */
  protected readonly recordingPending: Signal<boolean> = computed(() => {
    const row = this.row();
    return !!row && !this.recordingDeleted() && !this.recordingUrl() && !!this.store?.isRecordingLinkPending(row.key);
  });
  protected readonly pendingTooltip = RESTORED_RECORDING_PENDING_TOOLTIP;
  protected readonly recordingDeletedTooltip = getPastMeetingArtifactDeletedTooltip('recording');
  protected readonly summaryDeletedTooltip = getPastMeetingArtifactDeletedTooltip('summary');
  protected readonly shownSummary: Signal<boolean> = computed(() => !this.summaryDeleted() && !!this.summaryContent());
  /** The organizer keeps a disabled Recording button after deleting it, whose menu offers the restore. */
  protected readonly recordingRestorable: Signal<boolean> = computed(() => this.organizer() && this.recordingDeleted());

  protected readonly shownTranscript: Signal<boolean> = computed(() => {
    const meeting: Partial<PastMeeting> | undefined = this.row()?.meeting;
    const key = this.row()?.key;
    // A change made this session outranks the feed flag and any deletion marker.
    const change = key ? this.transcriptState.changeOf(key) : undefined;
    if (change) return change === 'restored';
    return meeting?.has_transcript === true && !this.isDeleted('transcript');
  });

  public constructor() {
    afterNextRender(() => {
      if (!isPlatformBrowser(this.platformId) || typeof ResizeObserver === 'undefined') return;
      const isTruncated = (element: ElementRef<HTMLElement> | undefined): boolean =>
        !!element && element.nativeElement.scrollWidth > element.nativeElement.clientWidth;
      const observer = new ResizeObserver(() => this.projectTruncated.set(isTruncated(this.projectNameElement())));
      // The card re-renders as data loads, so observe its host rather than elements that come and go.
      observer.observe(this.host.nativeElement);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected openTranscript(event: Event): void {
    // The card itself opens the drawer on click.
    event.stopPropagation();
    const row = this.row();
    if (!row) return;
    const store = this.store;
    this.dialogs.openTranscript(row.key, row, { onDeleted: () => store?.applyArtifactDeleted(row.key, 'transcript') });
  }

  protected open(): void {
    const row = this.row();
    // Releasing a text selection inside the card is not a click on it.
    if (!row || window.getSelection()?.toString()) return;
    this.details.open(row, 'last_card');
  }

  /** A plain click on the title opens the drawer; a modified click keeps the link's own behaviour. */
  protected onTitleClick(event: MouseEvent): void {
    event.stopPropagation();
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    this.open();
  }

  /** Keeps a link click from also opening the card; a plain click navigates in-app. */
  protected onLinkClick(event: MouseEvent, url: string): void {
    event.stopPropagation();
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void this.router.navigateByUrl(url);
  }

  /** The split button's main half stops the click itself, so it passes no event. */
  protected openSummary(event?: Event): void {
    event?.stopPropagation();
    const row = this.row();
    const summary = this.summary();
    if (!row || !summary || !this.summaryContent()) return;
    this.dialogs.openSummary(row, summary, (change) => this.summaryChange.emit({ key: row.key, summary: change }), {
      onDeleted: () => this.store?.applyArtifactDeleted(row.key, 'summary'),
    });
  }

  /** Organizer only: confirms and deletes, then the card and the list row show it as a disabled, struck-through button. */
  protected deleteArtifact(kind: PastMeetingArtifactKind): void {
    const row = this.row();
    const summaryUid = this.summary()?.uid ?? null;
    if (!row || !this.organizer() || (kind === 'summary' && !summaryUid)) return;
    // The store outlives this card, so the deletion lands even if the card is gone when the delete finishes.
    const store = this.store;
    this.artifactDelete.delete(row.key, kind, summaryUid, () => store?.applyArtifactDeleted(row.key, kind));
  }

  /** Organizer only: restores the recording, then the card and the list row show their buttons again. */
  protected restoreRecording(): void {
    const row = this.row();
    if (!row || !this.organizer()) return;
    // The store outlives this card, so the restore lands even if the card is gone when it finishes.
    const store = this.store;
    this.artifactRestore.restore(row.key, 'recording', () => store?.applyArtifactRestored(row.key, 'recording'));
  }

  protected openRecording(shareUrl: string): void {
    this.dialogs.openRecording(shareUrl);
  }

  protected copyRecordingLink(shareUrl: string): void {
    this.dialogs.copyRecordingLink(shareUrl);
  }

  private initWhen(): Signal<string> {
    return computed(() => {
      const row = this.row();
      return row ? formatMeetingWhen(row.startTime, row.durationMinutes) : '';
    });
  }

  private initSummaryContent(): Signal<string | null> {
    return computed(() => getPastMeetingSummaryContent(this.row()?.meeting, this.summary()));
  }

  private isDeleted(kind: PastMeetingArtifactKind): boolean {
    const row = this.row();
    return !!row && !!this.store?.isArtifactDeleted(row, kind);
  }
}
