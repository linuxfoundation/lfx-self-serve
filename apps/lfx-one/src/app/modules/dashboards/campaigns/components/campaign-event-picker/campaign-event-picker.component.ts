// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { CampaignUpcomingEvent, CampaignUpcomingEventOption, CampaignUpcomingEventsState } from '@lfx-one/shared/interfaces';
import { campaignUpcomingEventLabel, findCampaignUpcomingEvent } from '@lfx-one/shared/utils';
import { CampaignService } from '@shared/services/campaign.service';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { catchError, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';

/**
 * Picks one of the Linux Foundation's upcoming events by name, so nobody has to find and paste an
 * event page's address. The list comes from the events site and is the same for every project.
 *
 * It reports rather than decides: `picked` carries the chosen event, `unavailable` says the list
 * could not be offered (it failed to load or is empty), and `unmatched` says the page already in
 * use is not one of the listed events. The host owns the URL field those two fall back to.
 */
@Component({
  selector: 'lfx-campaign-event-picker',
  imports: [UiComboboxComponent, UiOptionComponent],
  templateUrl: './campaign-event-picker.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignEventPickerComponent {
  private readonly campaignService = inject(CampaignService);

  /** The project the request is made under. The list itself does not depend on it. */
  public readonly projectSlug = input.required<string>();
  /** The event page currently in use, shown as the picked event when it is one of the listed ones. */
  public readonly selectedUrl = input('');
  public readonly disabled = input(false);
  public readonly label = input('Event');

  public readonly picked = output<CampaignUpcomingEvent>();
  public readonly unavailable = output<void>();
  public readonly unmatched = output<string>();

  protected readonly state: Signal<CampaignUpcomingEventsState> = this.initState();
  protected readonly options: Signal<CampaignUpcomingEventOption[]> = computed(() =>
    this.state().events.map((event) => ({ url: event.url, label: campaignUpcomingEventLabel(event) }))
  );
  /** The listed event whose page is in use, or null. */
  protected readonly selected: Signal<CampaignUpcomingEvent | null> = computed(() => findCampaignUpcomingEvent(this.state().events, this.selectedUrl()));
  protected readonly selectedValue: Signal<string | null> = computed(() => this.selected()?.url ?? null);

  public constructor() {
    effect(() => {
      const state = this.state();
      if (state.status === 'failed' || (state.status === 'loaded' && state.events.length === 0)) {
        this.unavailable.emit();
        return;
      }
      const url = this.selectedUrl().trim();
      if (state.status === 'loaded' && url !== '' && this.selected() === null) {
        this.unmatched.emit(url);
      }
    });
  }

  protected onValueChange(value: string | null): void {
    const event = this.state().events.find((candidate) => candidate.url === value);
    // The combobox also reports the value it was just given, so a pick equal to the page already
    // in use is not a new choice.
    if (event && event.url !== this.selected()?.url) {
      this.picked.emit(event);
    }
  }

  private initState(): Signal<CampaignUpcomingEventsState> {
    const loading: CampaignUpcomingEventsState = { status: 'loading', events: [], stale: false };
    return toSignal(
      toObservable(this.projectSlug).pipe(
        map((slug) => slug.trim()),
        distinctUntilChanged(),
        switchMap((slug) => {
          if (slug === '') {
            return of(loading);
          }
          return this.campaignService.getUpcomingEvents(slug).pipe(
            map((result): CampaignUpcomingEventsState => ({ status: 'loaded', events: result.events, stale: result.stale })),
            catchError(() => of<CampaignUpcomingEventsState>({ status: 'failed', events: [], stale: false })),
            startWith(loading)
          );
        })
      ),
      { initialValue: loading }
    );
  }
}
