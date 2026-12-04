// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, ChangeDetectionStrategy, Component, computed, inject, Injector, input, output, Signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { CampaignUpcomingEvent, CampaignUpcomingEventOption, CampaignUpcomingEventsState } from '@lfx-one/shared/interfaces';
import { campaignUpcomingEventLabel, findCampaignUpcomingEvent } from '@lfx-one/shared/utils';
import { CampaignService } from '@shared/services/campaign.service';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { catchError, distinctUntilChanged, filter, map, of, startWith, switchMap } from 'rxjs';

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
  private readonly injector = inject(Injector);
  private readonly combobox = viewChild(UiComboboxComponent);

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

  /** True when the list cannot be offered: it failed to load, or loaded empty. */
  private readonly listUnavailable: Signal<boolean> = computed(() => {
    const state = this.state();
    return state.status === 'failed' || (state.status === 'loaded' && state.events.length === 0);
  });
  /** The page in use when the list loaded and it is not one of the listed events; else empty. */
  private readonly unmatchedUrl: Signal<string> = computed(() => {
    const url = this.selectedUrl().trim();
    return this.state().status === 'loaded' && !this.listUnavailable() && url !== '' && this.selected() === null ? url : '';
  });

  public constructor() {
    toObservable(this.listUnavailable)
      .pipe(
        filter((unavailable) => unavailable),
        takeUntilDestroyed()
      )
      .subscribe(() => this.unavailable.emit());
    toObservable(this.unmatchedUrl)
      .pipe(
        filter((url) => url !== ''),
        takeUntilDestroyed()
      )
      .subscribe((url) => this.unmatched.emit(url));
  }

  protected onValueChange(value: string | null): void {
    const event = this.state().events.find((candidate) => candidate.url === value);
    // The combobox also reports the value it was just given, so a pick equal to the page already
    // in use is not a new choice.
    if (event && event.url !== this.selected()?.url) {
      this.picked.emit(event);
      // The parent may hold the pick for a start-over confirmation, or the operator may cancel it:
      // the combobox then still shows the event just chosen while the confirmed one is unchanged,
      // and choosing it again emits nothing. Once the parent's answer has rendered, show what it
      // confirmed.
      afterNextRender(() => this.combobox()?.writeValue(this.selectedValue()), { injector: this.injector });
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
