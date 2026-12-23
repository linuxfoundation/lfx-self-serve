// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, Signal, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { MeetingVisibility, MeetingVisibilityKind } from '@lfx-one/shared/enums';
import {
  Meeting,
  MeetingDashboardView,
  MeetingHomeAttendance,
  MeetingHomeRow,
  MeetingHomeRowLink,
  MeetingHomeRowOrganizer,
  MeetingHomeRowProject,
  MeetingHomeRowType,
  MeetingRegisterDialogData,
  MeetingVisibilityInfo,
  PastMeeting,
  PublicMeetingRegistrationResponse,
} from '@lfx-one/shared/interfaces';
import {
  getMeetingGroupNames,
  getMeetingHomeAttendance,
  getMeetingHomeRowLink,
  getMeetingHomeRowOrganizers,
  getMeetingHomeRowProject,
  getMeetingHomeRowType,
  getMeetingRecurrenceLabel,
  getMeetingRecurrenceTooltip,
  getMeetingSeriesUid,
  getMeetingVisibilityBadges,
  getMeetingWhenParts,
} from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { Observable, switchMap, take } from 'rxjs';
import { UiAvatarComponent } from '@shared/uikit/avatar/avatar.component';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';

import { MeetingsHomeDetailsService } from '../../services/meetings-home-details.service';
import { MeetingsHomeFeed } from '../../services/meetings-home-feed';
import { MeetingsHomeJoinService } from '../../services/meetings-home-join.service';
import { MeetingsHomeResizeService } from '../../services/meetings-home-resize.service';
import { MeetingsHomeStore } from '../../services/meetings-home.store';
import { MeetingDateTileComponent } from '../meeting-date-tile/meeting-date-tile.component';
import { MeetingDetailsRegisterModalComponent } from '../meeting-details-drawer/register/meeting-details-register-modal.component';
import { MeetingHomeActionsComponent } from '../meeting-home-actions/meeting-home-actions.component';
import { MeetingHostKeyComponent } from '../meeting-host-key/meeting-host-key.component';
import { MeetingHomeAttendancePopupComponent } from '../meeting-home-attendance-popup/meeting-home-attendance-popup.component';
import { MeetingHomeArtifactsComponent } from '../meeting-home-artifacts/meeting-home-artifacts.component';
import { MeetingProjectLogoComponent } from '../meeting-project-logo/meeting-project-logo.component';
import { MeetingRsvpControlsComponent } from '../meeting-rsvp-controls/meeting-rsvp-controls.component';

/**
 * One row of the meetings home list: date tile with visibility badges, project eyebrow, title and two meta lines.
 * @description Clicking the row opens the meeting details drawer; the project eyebrow opens the project instead.
 */
@Component({
  selector: 'lfx-meeting-home-row',
  imports: [
    MeetingDateTileComponent,
    MeetingHomeActionsComponent,
    MeetingHomeArtifactsComponent,
    MeetingHomeAttendancePopupComponent,
    MeetingHostKeyComponent,
    MeetingProjectLogoComponent,
    MeetingRsvpControlsComponent,
    UiAvatarComponent,
    UiBadgeComponent,
    UiButtonComponent,
    UiTooltipDirective,
  ],
  templateUrl: './meeting-home-row.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class MeetingHomeRowComponent {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly userService = inject(UserService);
  private readonly meetingService = inject(MeetingService);
  private readonly modal = inject(UiModalService);
  private readonly resize = inject(MeetingsHomeResizeService);
  private readonly store = inject(MeetingsHomeStore);
  private readonly joinService = inject(MeetingsHomeJoinService);
  private readonly details = inject(MeetingsHomeDetailsService);
  // A single project's list names no project on its rows; the drawer still does.
  private readonly feed = inject(MeetingsHomeFeed, { optional: true });
  private readonly titleElement = viewChild.required<ElementRef<HTMLElement>>('titleElement');
  private readonly projectNameElement = viewChild<ElementRef<HTMLElement>>('projectName');

  public readonly row = input.required<MeetingHomeRow>();
  public readonly view = input.required<MeetingDashboardView>();

  protected readonly titleTruncated = signal(false);
  protected readonly projectTruncated = signal(false);
  /** A Past row of a date that ended but is still in its join buffer: it keeps the upcoming row's Join and menu, but takes no RSVP. */
  protected readonly live: Signal<boolean> = computed(() => this.view() === 'past' && this.row().inJoinBuffer === true);
  protected readonly rowView: Signal<MeetingDashboardView> = computed(() => (this.live() ? 'upcoming' : this.view()));
  protected readonly past: Signal<boolean> = computed(() => this.rowView() === 'past');
  /** The past row whose deleted recording the organizer can restore from the options menu: this row, or the record merged into a live one. */
  protected readonly restorableRecordingRow: Signal<MeetingHomeRow | null> = this.initRestorableRecordingRow();
  protected readonly link: Signal<MeetingHomeRowLink> = computed(() => getMeetingHomeRowLink(this.row(), this.rowView()));
  // Public needs no badge on the tile.
  protected readonly visibilityBadges: Signal<MeetingVisibilityInfo[]> = computed(() =>
    getMeetingVisibilityBadges(this.row().meeting).filter((badge) => badge.kind !== MeetingVisibilityKind.PUBLIC)
  );
  protected readonly project: Signal<MeetingHomeRowProject | null> = computed(() =>
    this.feed?.showsProject() === false ? null : getMeetingHomeRowProject(this.row().meeting)
  );
  protected readonly when: Signal<string[]> = this.initWhen();
  protected readonly meetingType: Signal<MeetingHomeRowType | null> = computed(() => getMeetingHomeRowType(this.row().meeting));
  protected readonly groups: Signal<string[]> = computed(() => getMeetingGroupNames(this.row().meeting));
  protected readonly recurrenceLabel: Signal<string | null> = computed(() => getMeetingRecurrenceLabel(this.row().meeting, this.row().occurrence));
  protected readonly recurrenceTooltip: Signal<string | null> = computed(() => getMeetingRecurrenceTooltip(this.row().meeting, this.row().occurrence));
  protected readonly attended: Signal<boolean> = this.initAttended();
  protected readonly attendance: Signal<MeetingHomeAttendance | null> = computed(() => getMeetingHomeAttendance(this.row(), this.past()));
  protected readonly organizers: Signal<MeetingHomeRowOrganizer[]> = computed(() =>
    getMeetingHomeRowOrganizers(this.row().meeting, this.userService.viewerUsername())
  );
  private readonly upcomingRow: Signal<MeetingHomeRow | null> = computed(() => (this.past() ? null : this.row()));
  /** Upcoming dates inside their join window get a Join button, as the Next meeting card does. */
  protected readonly joinable: Signal<boolean> = this.joinService.joinable(this.upcomingRow, this.store.now);
  protected readonly joinUrl: Signal<string | null> = this.joinService.joinUrl(this.upcomingRow, this.joinable);
  /** The viewer's host key while the date is joinable and not over; null shows no Host key button. */
  protected readonly hostKey: Signal<string | null> = this.joinService.hostKey(this.upcomingRow, this.joinable, this.store.now);
  /** At 480px or less attendance shares the last line with Join, and Host key when shown, so it keeps clear of them. */
  protected readonly attendancePadding: Signal<string> = computed(() => {
    if (!this.joinable()) return '';
    return this.hostKey() ? 'pr-[170px] @[481px]:pr-0' : 'pr-[80px] @[481px]:pr-0';
  });
  /** Register replaces the RSVP in a project's list on a public, unrestricted date the viewer is not invited to, as in the drawer. */
  protected readonly canRegister: Signal<boolean> = this.initCanRegister();

  public constructor() {
    this.initTruncation();
  }

  protected open(): void {
    // Releasing a text selection inside the row is not a click on it.
    if (window.getSelection()?.toString()) return;
    this.details.open(this.row(), 'row');
  }

  /** A plain click on the title opens the drawer; a modified click keeps the link's own behaviour. */
  protected onTitleClick(event: MouseEvent): void {
    event.stopPropagation();
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    this.details.open(this.row(), 'row');
  }

  /** Opens Register for Meeting with this row as its context; a success marks the series invited until the feed lists it. */
  protected register(): void {
    const row = this.row();
    const data: MeetingRegisterDialogData = { meetingId: getMeetingSeriesUid(row.meeting), meetingTitle: row.title, user: this.userService.user(), row };
    // Not dismissible mid-request, so a registration that succeeds always reaches the list.
    const ref = this.modal.open<PublicMeetingRegistrationResponse, MeetingRegisterDialogData, MeetingDetailsRegisterModalComponent>(
      MeetingDetailsRegisterModalComponent,
      { data },
      { closePredicate: (_result, _config, dialog) => !(dialog instanceof MeetingDetailsRegisterModalComponent && dialog.submitting()) }
    );
    const stopClosingOnDestroy = this.destroyRef.onDestroy(() => ref.close());
    ref.closed.pipe(take(1)).subscribe((registrant) => {
      stopClosingOnDestroy();
      if (!registrant) return;
      this.meetingService.clearRemovedRegistration(row.meeting.id);
      this.store.markSelfInvited(row.meeting.id, registrant.uid ? [registrant.uid] : []);
      this.userService.refreshUserMeetings();
    });
  }

  protected join(): void {
    if (this.joinable()) this.joinService.join(this.row().meeting, this.joinUrl());
  }

  /** Keeps a link click from also opening the row; a plain same-tab click navigates in-app. */
  protected onLinkClick(event: MouseEvent, url: string, newTab: boolean): void {
    event.stopPropagation();
    if (newTab || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void this.router.navigateByUrl(url);
  }

  private initAttended(): Signal<boolean> {
    return computed(() => {
      const meeting: Meeting | PastMeeting = this.row().meeting;
      return this.past() && 'user_attended' in meeting && meeting.user_attended === true;
    });
  }

  private initCanRegister(): Signal<boolean> {
    return computed(() => {
      const { meeting } = this.row();
      const invited = !!meeting.invited && !this.meetingService.removedRegistrationMeetingIds().has(meeting.id);
      return (
        this.feed?.scope === 'project' &&
        this.view() === 'upcoming' &&
        !this.joinable() &&
        this.userService.authenticated() &&
        !meeting.organizer &&
        !invited &&
        !meeting.restricted &&
        meeting.visibility === MeetingVisibility.PUBLIC
      );
    });
  }

  private initRestorableRecordingRow(): Signal<MeetingHomeRow | null> {
    return computed(() => {
      const pastRow = this.past() ? this.row() : this.row().pastRow;
      return pastRow?.meeting.organizer === true && this.store.isArtifactDeleted(pastRow, 'recording') ? pastRow : null;
    });
  }

  private initWhen(): Signal<string[]> {
    return computed(() => {
      const { startTime, durationMinutes } = this.row();
      return getMeetingWhenParts(startTime, durationMinutes);
    });
  }

  /** Watches the title, and the project name whenever the row shows one, for text cut off by its width. */
  private initTruncation(): void {
    toObservable(computed(() => ({ title: this.titleElement().nativeElement, projectName: this.projectNameElement()?.nativeElement })))
      .pipe(
        switchMap(
          ({ title, projectName }) =>
            new Observable<void>(() =>
              this.resize.observe(projectName ? [title, projectName] : [title], () => {
                this.titleTruncated.set(title.scrollWidth > title.clientWidth);
                this.projectTruncated.set(!!projectName && projectName.scrollWidth > projectName.clientWidth);
              })
            )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
  }
}
