// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, Signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { environment } from '@environments/environment';
import { PHONE_MEDIA_QUERY } from '@lfx-one/shared/constants';
import { MeetingHomeRowProject, MeetingOccurrence } from '@lfx-one/shared/interfaces';
import { getMeetingHomeRowProject, getMeetingShareUrl, isPastMeetingCalendarRow, resolveMeetingHomeRowOccurrence } from '@lfx-one/shared/utils';
import { MeetingMessageDialogData } from '@lfx-one/shared/interfaces/meeting-message-redesign.interface';
import { canMessageMeetingGuests } from '@lfx-one/shared/utils/meeting-message-redesign.utils';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiDrawerContext } from '@shared/uikit/drawer/drawer.context';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuSeparatorComponent } from '@shared/uikit/menu/menu-separator.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { injectIsMobileViewport } from '@shared/utils/mobile-viewport.util';

import { MeetingsHomeDeleteService } from '../../../services/meetings-home-delete.service';
import { MeetingsHomeEditService } from '../../../services/meetings-home-edit.service';
import { MeetingMessageDialogsService } from '../../../services/meeting-message-dialogs.service';
import { MeetingDetailsContext } from '../meeting-details.context';
import { MeetingDetailsSource } from '../meeting-details.source';
import { MeetingDetailsProjectLinkComponent } from '../project-link/meeting-details-project-link.component';
import { MeetingDetailsOwnActionsComponent } from '../tools/own-actions/meeting-details-own-actions.component';

/**
 * Sticky top row of the meeting details drawer: the compact project and title once the big title scrolls away, Copy Link,
 * the ⋯ menu (organizer actions including Cancel Occurrence and Delete Meeting, Subscribe to Calendar on a page, and the viewer's own actions on phones) and Close. On a page it leads with the project instead.
 */
@Component({
  selector: 'lfx-meeting-details-header',
  imports: [MeetingDetailsProjectLinkComponent, UiButtonComponent, UiMenuComponent, UiMenuItemComponent, UiMenuSeparatorComponent, UiTooltipDirective],
  templateUrl: './meeting-details-header.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingDetailsHeaderComponent {
  private readonly clipboard = inject(Clipboard);
  private readonly toast = inject(UiToastService);
  /** Null outside a drawer, which drops Close. */
  protected readonly drawer = inject(UiDrawerContext, { optional: true });
  private readonly source = inject(MeetingDetailsSource);
  private readonly editService = inject(MeetingsHomeEditService);
  private readonly deleteService = inject(MeetingsHomeDeleteService);
  private readonly messageDialogs = inject(MeetingMessageDialogsService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly context = inject(MeetingDetailsContext);
  private readonly moreButton = viewChild<UiButtonComponent>('moreButton');

  /** The big title has scrolled under this row, so the compact title shows. */
  public readonly compact = input(false);
  /** The viewer's Resend Invite and Remove Myself, which move into the ⋯ menu on phones. */
  public readonly ownActions = input<MeetingDetailsOwnActionsComponent | null>(null);

  protected readonly phone: Signal<boolean> = injectIsMobileViewport(PHONE_MEDIA_QUERY);

  protected readonly project: Signal<MeetingHomeRowProject | null> = computed(() => getMeetingHomeRowProject(this.context.meeting()));
  /** Organizer of an upcoming meeting with a project slug, which the editor needs; never a past row (as the row menu). */
  protected readonly canEdit: Signal<boolean> = computed(
    () =>
      this.context.organizer() &&
      this.context.state() !== 'ended' &&
      !!this.context.meeting().project_slug &&
      !isPastMeetingCalendarRow(this.context.row().meeting)
  );
  /** Any organizer, on upcoming and ended dates alike, as the row menu. */
  protected readonly canDuplicate: Signal<boolean> = computed(() => this.context.organizer());
  /** Any organizer, on upcoming and ended dates alike, as the row menu; an ended date deletes its parent meeting. */
  protected readonly canDelete: Signal<boolean> = computed(() => this.context.organizer());
  /** The shown upcoming date of a series, also when the list left out its occurrence; null hides Cancel Occurrence. */
  protected readonly cancellableOccurrence: Signal<MeetingOccurrence | null> = computed(() =>
    this.canDelete() && this.context.state() !== 'ended' && !isPastMeetingCalendarRow(this.context.row().meeting)
      ? resolveMeetingHomeRowOccurrence({ ...this.context.shownRow(), occurrence: this.context.occurrence() }, this.context.meeting(), this.context.now())
      : null
  );
  /** Whoever can delete the meeting can also cancel an upcoming shown date; never a past row, as Edit. */
  protected readonly canCancel: Signal<boolean> = computed(() => !!this.cancellableOccurrence());

  /** Message Guests and Resend Invites: an organizer on an upcoming, not cancelled date; never a past row (#6840). */
  protected readonly canMessage: Signal<boolean> = computed(() =>
    canMessageMeetingGuests(
      this.context.meeting(),
      this.context.shownRow().occurrence,
      this.context.state() !== 'ended' && !isPastMeetingCalendarRow(this.context.row().meeting)
    )
  );

  /** The page's project calendar feed, which lists public meetings only (the legacy page's rule). */
  protected readonly canSubscribe: Signal<boolean> = computed(
    () => !!this.source.subscribeToCalendar && this.context.meeting().visibility === 'public' && !!this.context.meeting().project_uid
  );

  protected readonly canResend: Signal<boolean> = computed(() => this.phone() && !!this.ownActions()?.canResend());
  protected readonly canRemove: Signal<boolean> = computed(() => this.phone() && !!this.ownActions()?.canRemove());

  protected copyLink(): void {
    // An ended date links to its past meeting record, which takes no passcode.
    const pastId = this.context.pastMeetingId();
    const meeting = this.context.meeting();
    // A coming date picked on a past row links to its series, not the past record the row holds.
    const id = pastId ?? (isPastMeetingCalendarRow(meeting) ? meeting.meeting_id : meeting.id);
    const url = getMeetingShareUrl(environment.urls.home, id, pastId ? null : meeting.password);
    if (!url || !this.clipboard.copy(url)) {
      this.toast.show({ variant: 'error', position: 'bottom-center', message: 'Copy Failed', description: 'Failed to copy link. Please try again.' });
      return;
    }
    this.toast.show({ variant: 'dark', message: 'Meeting link copied to clipboard' });
  }

  /** The menu item goes away with the menu, so the confirmation hands focus back to ⋯ instead. */
  protected confirmResend(): void {
    this.moreButton()?.focus();
    this.ownActions()?.confirmResend();
  }

  /** The menu item goes away with the menu, so the confirmation hands focus back to ⋯ instead. */
  protected confirmRemove(): void {
    this.moreButton()?.focus();
    this.ownActions()?.confirmRemove();
  }

  /** The menu item goes away with the menu, so the drawer hands focus back to ⋯ when it closes. */
  protected messageGuests(): void {
    this.moreButton()?.focus();
    this.messageDialogs.openMessage(this.messageDialogData());
  }

  protected resendInvites(): void {
    this.moreButton()?.focus();
    this.messageDialogs.openResend(this.messageDialogData());
  }

  /** An ended date copies its past record; a coming date its series, as Copy Meeting Link picks. */
  protected duplicateMeeting(): void {
    const pastId = this.context.pastMeetingId();
    const meeting = this.context.meeting();
    const source = pastId ? { sourcePastMeetingUid: pastId } : { meetingUid: isPastMeetingCalendarRow(meeting) ? meeting.meeting_id : meeting.id };
    this.editService.duplicate(source, meeting.project_uid, this.source.hostRef);
  }

  protected editMeeting(): void {
    // A recurring meeting's scope question opens over the drawer, which closes only once the editor opens.
    this.editService.edit(this.context.shownRow(), undefined, this.source.hostRef);
  }

  protected subscribeToCalendar(): void {
    this.source.subscribeToCalendar?.(this.context.meeting());
  }

  protected cancelOccurrence(): void {
    const occurrence = this.cancellableOccurrence();
    if (!occurrence) return;
    // The drawer closes on a date that no longer exists; a page moves on to another one.
    this.deleteService
      .cancelOccurrence(this.context.shownRow(), occurrence, 'drawer')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((cancelled) => {
        if (!cancelled) return;
        this.drawer?.requestClose();
        this.source.occurrenceCancelled?.(this.context.meeting(), occurrence);
      });
  }

  protected deleteMeeting(): void {
    // The drawer closes on a meeting that no longer exists; a page leaves for the meetings list.
    this.deleteService
      .delete(this.context.shownRow(), 'drawer')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((deleted) => {
        if (!deleted) return;
        this.drawer?.requestClose();
        this.source.meetingDeleted?.();
      });
  }

  protected close(): void {
    this.drawer?.requestClose();
  }

  /** The meeting details already show the meeting, so the dialog only draws a divider. */
  private messageDialogData(): MeetingMessageDialogData {
    const row = this.context.shownRow();
    return { meeting: this.context.meeting(), occurrence: row.occurrence, row, origin: 'drawer', selectedRegistrantUids: [] };
  }
}
