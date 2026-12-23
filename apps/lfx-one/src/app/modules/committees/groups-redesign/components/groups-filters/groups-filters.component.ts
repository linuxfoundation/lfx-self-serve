// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, model, Signal, signal, viewChild } from '@angular/core';
import { GROUPS_HOME_DEFAULT_FILTERS, GROUPS_HOME_FILTERS_PANEL_WIDTH, GROUPS_JOIN_MODE_FILTER_ORDER, PHONE_MEDIA_QUERY } from '@lfx-one/shared/constants';
import { FilterOption, GroupsHomeFilters, GroupsHomeVotingCounts, UiFocusable } from '@lfx-one/shared/interfaces';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { injectIsMobileViewport } from '@shared/utils/mobile-viewport.util';

/**
 * Filters button of the groups page, with the applied-filter count, and its popover.
 * @description Each change applies at once; the footer's Reset Filters shows only while a filter is applied.
 */
@Component({
  selector: 'lfx-groups-filters',
  imports: [UiButtonComponent, UiBadgeComponent, UiSelectComponent, UiOptionComponent],
  templateUrl: './groups-filters.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
})
export class GroupsFiltersComponent implements UiFocusable {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly button = viewChild(UiButtonComponent);
  private readonly phone = injectIsMobileViewport(PHONE_MEDIA_QUERY);

  /** Foundations, then projects. */
  public readonly scopeOptions = input.required<FilterOption<string>[]>();
  public readonly votingCounts = input.required<GroupsHomeVotingCounts>();
  /** Join mode options on a project or foundation page, which shows them instead of the foundation or project. */
  public readonly joinModeOptions = input<FilterOption<string>[] | null>(null);
  /** Applied filters; emits on every change in the popover. */
  public readonly filters = model.required<GroupsHomeFilters>();

  /** The panel width, or the full width of the control on phones. */
  protected readonly panelWidth = signal(GROUPS_HOME_FILTERS_PANEL_WIDTH);
  protected readonly appliedCount: Signal<number> = computed(() => Object.values(this.filters()).filter((value) => value !== null).length);
  protected readonly buttonLabel: Signal<string> = computed(() => (this.appliedCount() ? `Filters, ${this.appliedCount()} applied` : ''));

  public focus(): void {
    this.button()?.focus();
  }

  protected measurePanel(): void {
    this.panelWidth.set(this.phone() ? this.host.nativeElement.offsetWidth : GROUPS_HOME_FILTERS_PANEL_WIDTH);
  }

  protected setScope(value: string | null): void {
    this.filters.update((filters) => ({ ...filters, scope: value || null }));
  }

  protected setVoting(value: string | null): void {
    this.filters.update((filters) => ({ ...filters, voting: value === 'enabled' || value === 'disabled' ? value : null }));
  }

  protected setJoinMode(value: string | null): void {
    this.filters.update((filters) => ({ ...filters, joinMode: GROUPS_JOIN_MODE_FILTER_ORDER.find((mode) => mode === value) ?? null }));
  }

  protected reset(close: () => void): void {
    this.filters.set(GROUPS_HOME_DEFAULT_FILTERS);
    close();
  }
}
