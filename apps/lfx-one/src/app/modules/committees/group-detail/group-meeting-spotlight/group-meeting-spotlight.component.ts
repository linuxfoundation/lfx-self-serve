// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, Injector, input, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Committee, MeetingHomeRow } from '@lfx-one/shared/interfaces';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UserService } from '@services/user.service';
import { skip } from 'rxjs';

import { MeetingComposerService } from '../../../meetings/meeting-composer/meeting-composer.service';
import { LastMeetingCardComponent } from '../../../meetings/meetings-redesign/components/last-meeting-card/last-meeting-card.component';
import { MeetingHomeActionsComponent } from '../../../meetings/meetings-redesign/components/meeting-home-actions/meeting-home-actions.component';
import { NextMeetingCardComponent } from '../../../meetings/meetings-redesign/components/next-meeting-card/next-meeting-card.component';
import { MeetingsHomeDeleteService } from '../../../meetings/meetings-redesign/services/meetings-home-delete.service';
import { MeetingsHomeDetailsService } from '../../../meetings/meetings-redesign/services/meetings-home-details.service';
import { MeetingsHomeEditService } from '../../../meetings/meetings-redesign/services/meetings-home-edit.service';
import { MeetingsHomeFeed } from '../../../meetings/meetings-redesign/services/meetings-home-feed';
import { MeetingsHomeStore } from '../../../meetings/meetings-redesign/services/meetings-home.store';
import { CommitteeMeetingsHomeFeed, MEETINGS_HOME_COMMITTEE } from './committee-meetings-home.feed';

/**
 * The Next and Last meeting cards of a group's Activity tab, on the meetings home's store over the group's meetings.
 * @description Side by side (3/5 and 2/5) above 720px, stacked below; the cards leave out their attendance block.
 */
@Component({
  selector: 'lfx-group-meeting-spotlight',
  imports: [NgTemplateOutlet, LastMeetingCardComponent, MeetingHomeActionsComponent, NextMeetingCardComponent, UiButtonComponent, UiEmptyStateComponent],
  providers: [
    // Resolved on first read: the store is created while this component is still being constructed.
    {
      provide: MEETINGS_HOME_COMMITTEE,
      useFactory: (): Signal<Committee> => {
        const injector = inject(Injector);
        return computed(() => injector.get(GroupMeetingSpotlightComponent).committee());
      },
    },
    { provide: MeetingsHomeFeed, useClass: CommitteeMeetingsHomeFeed },
    MeetingsHomeStore,
    MeetingsHomeEditService,
    MeetingsHomeDeleteService,
    MeetingsHomeDetailsService,
  ],
  templateUrl: './group-meeting-spotlight.component.html',
  // The cards read this named container for their stacked and narrow layouts.
  host: { class: 'block @container/meeting-spotlight', '[class.hidden]': 'noMeetings()' },
})
export class GroupMeetingSpotlightComponent {
  protected readonly store = inject(MeetingsHomeStore);

  public readonly committee = input.required<Committee>();

  /** The Next meeting card's date as a one-item list, so its menu is keyed by row. */
  protected readonly nextRows: Signal<MeetingHomeRow[]> = computed(() => {
    const row = this.store.nextCardRow();
    return row ? [row] : [];
  });
  /** The Last meeting as a one-item list, so its menu is keyed by row. */
  protected readonly lastRows: Signal<MeetingHomeRow[]> = computed(() => {
    const row = this.store.lastMeeting();
    return row ? [row] : [];
  });
  protected readonly noUpcoming: Signal<boolean> = computed(() => !this.store.upcomingLoading() && !this.store.upcomingFailed() && !this.store.nextCardRow());
  protected readonly noPast: Signal<boolean> = computed(() => !this.store.lastMeetingLoading() && !this.store.lastMeetingFailed() && !this.store.lastMeeting());
  protected readonly noMeetings: Signal<boolean> = computed(() => this.noUpcoming() && this.noPast());

  public constructor() {
    const userService = inject(UserService);
    // The card menus' Edit and Duplicate save in place, so refetch; skip(1) drops the replayed count.
    toObservable(inject(MeetingComposerService).saveCount)
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe(() => {
        userService.refreshUserMeetings();
        userService.refreshUserPastMeetings();
      });
  }
}
