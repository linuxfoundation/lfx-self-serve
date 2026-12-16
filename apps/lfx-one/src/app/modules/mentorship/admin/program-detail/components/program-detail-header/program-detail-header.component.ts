// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, output, PLATFORM_ID, signal, viewChild, viewChildren } from '@angular/core';
import { ButtonComponent } from '@components/button/button.component';
import { MenuComponent } from '@components/menu/menu.component';
import { ToggleComponent } from '@components/toggle/toggle.component';
import { environment } from '@environments/environment';
import {
  MENTORSHIP_ACCEPT_MENTOR_REQUESTS_HELP,
  MENTORSHIP_ACCEPT_MENTOR_REQUESTS_LABEL,
  MENTORSHIP_ADMIN_COUNT_UNAVAILABLE_LABEL,
  MENTORSHIP_MENTOR_REQUESTS_CLOSED_NOTE,
  MENTORSHIP_PROGRAM_HIDE_CONFIRM,
  MENTORSHIP_PROGRAM_HIDE_DESCRIPTION,
  MENTORSHIP_PROGRAM_HIDEABLE_STATUSES,
  MENTORSHIP_PROGRAM_PUBLISHED_STATUSES,
  MENTORSHIP_PROGRAM_STATUS_BADGE_CLASSES,
  MENTORSHIP_PROGRAM_STATUS_LABELS,
  MENTORSHIP_PROGRAM_UNHIDE_CONFIRM,
  MENTORSHIP_PROGRAM_UNHIDE_DESCRIPTION,
} from '@lfx-one/shared/constants';
import {
  MentorshipAdminProgramTabCounts,
  MentorshipProgram,
  MentorshipProgramDetailTab,
  MentorshipProgramMenuItem,
  MentorshipProgramSubmitter,
  MentorshipProgramVisibilityAction,
} from '@lfx-one/shared/interfaces';
import { buildMentorshipProgramsUrl, getMentorshipProgramDetailTabs } from '@lfx-one/shared/utils';
import { ConfirmationService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';

import { ProgramMetaComponent } from '../../../../components/program-meta/program-meta.component';

/**
 * Admin program-detail header: title, season line, status, created date and program admin, View Public Page (published programs only, since the public
 * site has no page for a pending, rejected or hidden one), Edit Program, a `…` menu that hides a
 * published program or unhides a hidden one after a confirm, the "Accept mentor requests" toggle, and underline tabs with count badges; a pending program
 * shows the Terms tab only. Visual spec matches the admin screenshot and the crowdfunding initiative header.
 */
@Component({
  selector: 'lfx-mentorship-program-detail-header',
  imports: [ButtonComponent, MenuComponent, ConfirmDialogModule, ProgramMetaComponent, ToggleComponent],
  providers: [ConfirmationService],
  templateUrl: './program-detail-header.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramDetailHeaderComponent {
  private readonly tabBtns = viewChildren<ElementRef<HTMLButtonElement>>('tabBtn');
  private readonly moreMenu = viewChild<MenuComponent>('moreMenu');
  private readonly platformId = inject(PLATFORM_ID);
  private readonly confirmationService = inject(ConfirmationService);

  public readonly program = input.required<MentorshipProgram>();
  /** Who submitted the program; `null` leaves the program admin out of the header. */
  public readonly submitter = input<MentorshipProgramSubmitter | null>(null);
  /** A count is `null` when its read failed; the badge then shows a dash. */
  public readonly tabCounts = input.required<MentorshipAdminProgramTabCounts>();
  public readonly activeTab = input.required<MentorshipProgramDetailTab>();
  /** Whether the Activity tab is listed: the flag is on and the viewer can read the program's history. */
  public readonly showActivity = input(false);
  public readonly tabChange = output<MentorshipProgramDetailTab>();
  /** True while a hide or unhide is saving; the `…` menu stays shut until it lands. */
  public readonly visibilityBusy = input(false);
  public readonly editClick = output<void>();
  /** Emitted once the admin confirms Hide or Unhide; the page writes it. */
  public readonly visibilityChange = output<MentorshipProgramVisibilityAction>();
  /** True while the "Accept mentor requests" setting is saving; the toggle is disabled until it lands. */
  public readonly mentorRequestsBusy = input(false);
  /** Emitted with the new "Accept mentor requests" value when the admin flips the toggle; the page writes it. */
  public readonly mentorRequestsChange = output<boolean>();

  /** Whether the `…` menu is open, for the trigger's `aria-expanded`. */
  protected readonly moreMenuOpen = signal(false);
  protected readonly mentorRequestsLabel = MENTORSHIP_ACCEPT_MENTOR_REQUESTS_LABEL;
  protected readonly mentorRequestsHelp = MENTORSHIP_ACCEPT_MENTOR_REQUESTS_HELP;
  protected readonly mentorRequestsClosedNote = MENTORSHIP_MENTOR_REQUESTS_CLOSED_NOTE;

  protected readonly statusLabel = computed(() => MENTORSHIP_PROGRAM_STATUS_LABELS[this.program().status]);
  protected readonly statusBadgeClass = computed(() => MENTORSHIP_PROGRAM_STATUS_BADGE_CLASSES[this.program().status]);
  protected readonly publicPageUrl = computed(() => buildMentorshipProgramsUrl(environment.urls.mentorship, this.program().id));
  protected readonly showPublicPage = computed(() => MENTORSHIP_PROGRAM_PUBLISHED_STATUSES.includes(this.program().status));
  protected readonly acceptMentorRequests = computed(() => this.program().acceptMentorRequests === true);
  /**
   * The setting is on, yet upstream says mentors cannot ask to join: the program is not published, or has no term left. Shown
   * only once upstream has answered (`false`, not unknown), so a save in flight does not flash it.
   */
  protected readonly mentorRequestsClosed = computed(() => this.acceptMentorRequests() && this.program().mentorRequestsOpen === false);

  /** Hide for a published program, Unhide for a hidden one; a pending or rejected program has no menu. */
  protected readonly moreMenuItems = computed<MentorshipProgramMenuItem[]>(() => {
    const status = this.program().status;
    if (status === 'hidden') {
      return [
        {
          action: 'unhide',
          label: 'Unhide Program',
          icon: 'fa-light fa-eye',
          description: MENTORSHIP_PROGRAM_UNHIDE_DESCRIPTION,
          command: () => this.confirmUnhide(),
        },
      ];
    }
    if (MENTORSHIP_PROGRAM_HIDEABLE_STATUSES.includes(status)) {
      return [
        {
          action: 'hide',
          label: 'Hide Program',
          icon: 'fa-light fa-eye-slash',
          description: MENTORSHIP_PROGRAM_HIDE_DESCRIPTION,
          danger: true,
          command: () => this.confirmHide(),
        },
      ];
    }
    return [];
  });

  /**
   * Each tab the program shows names the count it reads, since tab values are kebab-case and count keys camelCase. A tab
   * with no count (Activity) shows no badge.
   */
  protected readonly tabItems = computed(() => {
    const counts = this.tabCounts();
    return getMentorshipProgramDetailTabs(this.program().status, this.showActivity()).map((tab) => ({
      ...tab,
      count: 'countKey' in tab ? (counts[tab.countKey] ?? MENTORSHIP_ADMIN_COUNT_UNAVAILABLE_LABEL) : null,
    }));
  });

  protected onTabClick(tab: MentorshipProgramDetailTab): void {
    this.tabChange.emit(tab);
  }

  protected onTabKeydown(event: KeyboardEvent): void {
    const tabs = this.tabItems().map((tab) => tab.value);
    const current = tabs.indexOf(this.activeTab());
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (current + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    if (next === null) return;

    event.preventDefault();
    this.tabChange.emit(tabs[next]);
    if (isPlatformBrowser(this.platformId)) {
      const target = next;
      setTimeout(() => this.tabBtns()[target]?.nativeElement.focus());
    }
  }

  protected onEditClick(): void {
    this.editClick.emit();
  }

  protected onMoreClick(event: Event): void {
    this.moreMenu()?.toggle(event);
  }

  private confirmHide(): void {
    this.confirmationService.confirm({
      header: 'Hide Program',
      message: MENTORSHIP_PROGRAM_HIDE_CONFIRM,
      acceptLabel: 'Hide',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => this.visibilityChange.emit('hide'),
    });
  }

  private confirmUnhide(): void {
    this.confirmationService.confirm({
      header: 'Unhide Program',
      message: MENTORSHIP_PROGRAM_UNHIDE_CONFIRM,
      acceptLabel: 'Unhide',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => this.visibilityChange.emit('unhide'),
    });
  }
}
