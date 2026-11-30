// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, Component, computed, ElementRef, inject, Injector, signal, type Signal, viewChild } from '@angular/core';
import { COMPOSER_GUEST_FILTER_THRESHOLD } from '@lfx-one/shared/constants';
import type { ComposerGuestChip, ComposerRedesignGuestRow, UiTabItem } from '@lfx-one/shared/interfaces';
import { composerGuestSubline, isMeetingSelfGuestListed } from '@lfx-one/shared/utils';
import { UiAvatarComponent } from '@shared/uikit/avatar/avatar.component';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';
import { UiTabsComponent } from '@shared/uikit/tabs/tabs.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { ConfirmationService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';

import { ComposerGuestsComponent } from '../../sections/composer-guests.component';
import { ComposerGroupMenuComponent } from './composer-group-menu.component';
import { ComposerGroupPickerComponent } from './composer-group-picker.component';
import { ComposerGuestsInputComponent } from './composer-guests-input.component';

/**
 * Invite guests section of the redesigned composer: the same state and handlers as the drawer's guests section, in the new layout.
 * @description Same `form` input as `ComposerGuestsComponent`, so the composer shell can swap one for the other.
 */
@Component({
  selector: 'lfx-composer-guests-redesign',
  imports: [
    ComposerGroupMenuComponent,
    ComposerGroupPickerComponent,
    ComposerGuestsInputComponent,
    ConfirmDialogModule,
    UiAvatarComponent,
    UiBadgeComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiNoteComponent,
    UiSearchInputComponent,
    UiTabsComponent,
    UiTooltipDirective,
  ],
  providers: [ConfirmationService],
  templateUrl: './composer-guests-redesign.component.html',
})
export class ComposerGuestsRedesignComponent extends ComposerGuestsComponent {
  private readonly sectionHost: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly sectionInjector = inject(Injector);

  protected readonly groupPicker = viewChild(ComposerGroupPickerComponent);
  protected readonly activeTab = signal('people');
  protected readonly rows: Signal<ComposerRedesignGuestRow[]> = this.initRows();
  protected readonly tabs: Signal<UiTabItem[]> = this.initTabs();
  protected readonly invitedGuestEmails: Signal<ReadonlySet<string> | null> = computed(() =>
    this.formService.guestsLoading() || this.formService.guestsLoadFailed()
      ? null
      : new Set(this.visibleGuests().map((guest) => guest.email?.toLowerCase() ?? ''))
  );
  protected readonly showFilter: Signal<boolean> = computed(() => this.guestCount() > COMPOSER_GUEST_FILTER_THRESHOLD || this.guestFilter() !== '');

  /**
   * Adds the field's guests through the same path as a single pick, keeping the field's order at the top of the list.
   * @description The registrant create needs both names, so a guest without them goes through the manual dialog prefilled, one at a time.
   */
  protected onGuestsAdd(chips: ComposerGuestChip[]): void {
    const guests = chips.map((chip) => ({
      email: chip.email,
      first_name: chip.first_name,
      last_name: chip.last_name,
      job_title: chip.job_title,
      org_name: chip.org_name,
      username: chip.username,
    }));
    const named = guests.filter((guest) => guest.first_name.trim() && guest.last_name.trim());
    // Each add goes to the top, so the last guest goes first.
    const added = [...named].reverse().filter((guest) => this.addDirectGuest(guest, named.length === 1));
    if (added.length > 1) {
      void this.liveAnnouncer.announce(`${added.length} guests added to the guest list.`, 'polite');
    }
    this.askForNames(guests.filter((guest) => !named.includes(guest)));
  }

  /** Add me can be pressed from the Groups tab; the new row and its focus are on People. */
  protected override onAddSelf(): void {
    this.activeTab.set('people');
    super.onAddSelf();
  }

  /** Reset Search goes away as the rows return, so focus moves to the search field, or the guest search once that hides. */
  protected onResetFilter(): void {
    this.onFilterChange('');
    if (this.showFilter()) {
      afterNextRender(() => this.sectionHost.nativeElement.querySelector<HTMLElement>('[data-testid="composer-guests-filter"] input')?.focus(), {
        injector: this.sectionInjector,
      });
    }
  }

  protected onFilterChange(value: string): void {
    this.guestFilterForm.controls.query.setValue(value);
    if (!this.showFilter()) {
      // Clearing the filter hid the field that held focus, so the guest search takes it.
      afterNextRender(() => this.sectionHost.nativeElement.querySelector<HTMLElement>('#composer-guest-search')?.focus(), { injector: this.sectionInjector });
    }
  }

  private initRows(): Signal<ComposerRedesignGuestRow[]> {
    return computed(() => {
      const self = this.selfGuest();
      const occurrenceEdit = this.isOccurrenceEdit();

      return this.filteredGuestRows().map((row) => ({
        ...row,
        isSelf: !!self && isMeetingSelfGuestListed(self, [row.guest]),
        subline: composerGuestSubline(row.guest, occurrenceEdit),
        canResend: this.canResendInvite(row.guest),
        resending: this.inviteResend.isResending(row.guest.uid),
      }));
    });
  }

  private initTabs(): Signal<UiTabItem[]> {
    return computed(() => {
      const people = this.guestCount();
      const groups = this.selectedCommittees().length;
      return [
        { value: 'people', label: 'People', count: people, countLabel: `${people} ${people === 1 ? 'person' : 'people'}` },
        { value: 'groups', label: 'Groups', count: groups, countLabel: `${groups} ${groups === 1 ? 'group' : 'groups'}` },
      ];
    });
  }

  private askForNames(queue: Record<string, unknown>[]): void {
    const [next, ...rest] = queue;
    if (next) {
      this.openManualDialog(next, () => this.askForNames(rest));
    }
  }
}
