// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, signal } from '@angular/core';
import { CardComponent } from '@components/card/card.component';
import { ProjectContextService } from '@app/shared/services/project-context.service';
import { FOUNDATION_EVENT_STATUS_OPTIONS, FOUNDATION_EVENT_TYPE_OPTIONS } from '@lfx-one/shared/constants';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { DiscoverEventsButtonComponent } from '../components/discover-events-button/discover-events-button.component';
import { EventsTopBarComponent } from '../components/events-top-bar/events-top-bar.component';
import { EventsListComponent } from './components/events-list/events-list.component';

@Component({
  selector: 'lfx-foundation-event-dashboard',
  imports: [CardComponent, DiscoverEventsButtonComponent, EventsTopBarComponent, EventsListComponent, PageHeaderComponent],
  templateUrl: './foundation-event-dashboard.component.html',
  styleUrl: './foundation-event-dashboard.component.scss',
})
export class FoundationEventDashboardComponent {
  private readonly projectContextService = inject(ProjectContextService);

  protected readonly foundationStatusOptions = FOUNDATION_EVENT_STATUS_OPTIONS;
  protected readonly foundationTypeOptions = FOUNDATION_EVENT_TYPE_OPTIONS;

  protected readonly selectedSearchQuery = signal('');
  protected readonly selectedStatus = signal<string | null>(null);
  protected readonly selectedType = signal<string | null>(null);
  protected readonly userFoundation = computed(() => this.projectContextService.selectedFoundation()?.name ?? null);

  protected onSearchQueryChange(value: string): void {
    this.selectedSearchQuery.set(value);
  }

  protected onStatusChange(value: string | null): void {
    this.selectedStatus.set(value);
  }

  protected onTypeChange(value: string | null): void {
    this.selectedType.set(value);
  }
}
