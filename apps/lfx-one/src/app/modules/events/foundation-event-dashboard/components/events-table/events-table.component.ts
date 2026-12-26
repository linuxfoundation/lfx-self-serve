// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import { EVENT_WORKSPACE_FLAG, FOUNDATION_EVENT_STATUS_SEVERITY_MAP } from '@lfx-one/shared/constants';
import { FoundationEventStatus } from '@lfx-one/shared/enums';
import { EventsResponse, FoundationEventWithActions, PageChangeEvent, SortChangeEvent } from '@lfx-one/shared/interfaces';
import { FeatureFlagService } from '@services/feature-flag.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';

@Component({
  selector: 'lfx-foundation-events-table',
  imports: [TableComponent, TagComponent, ButtonComponent, DecimalPipe, RouterLink],
  templateUrl: './events-table.component.html',
  styleUrls: ['./events-table.component.scss'],
})
export class EventsTableComponent {
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly personaService = inject(PersonaService);
  private readonly route = inject(ActivatedRoute);
  private readonly projectContextService = inject(ProjectContextService);

  /** The list's own query params (the selected project) ride along to the workspace, which its guard needs. */
  private readonly routeQueryParams = toSignal(this.route.queryParams, { initialValue: {} });

  /**
   * `project` follows the selected foundation, not the URL snapshot: switching foundations in place updates the address
   * bar without updating `ActivatedRoute`, so the route's `project` can still name the previous foundation.
   */
  protected readonly workspaceQueryParams = computed(() => {
    const slug = this.projectContextService.selectedFoundation()?.slug;
    return slug ? { ...this.routeQueryParams(), project: slug } : this.routeQueryParams();
  });

  /** The workspace link shows only for the people the page admits (EDs and LF staff) and while its flag is on; the server enforces both. */
  protected readonly workspaceFlag = this.featureFlagService.getBooleanFlag(EVENT_WORKSPACE_FLAG, false);
  protected readonly showWorkspaceLink = computed(() => this.workspaceFlag() && this.personaService.canViewExecutiveDashboards());

  public readonly eventsResponse = input.required<EventsResponse>();
  public readonly isPastEvents = input<boolean>(false);
  public readonly loading = input<boolean>(false);
  public readonly sortField = input<string>('EVENT_START_DATE');
  public readonly sortOrder = input<'ASC' | 'DESC'>('ASC');
  public readonly pageChange = output<PageChangeEvent>();
  public readonly sortChange = output<SortChangeEvent>();

  protected readonly statusSeverityMap = FOUNDATION_EVENT_STATUS_SEVERITY_MAP;

  protected readonly sortIcons = computed(() => {
    const field = this.sortField();
    const order = this.sortOrder();
    const getIcon = (f: string): string => {
      if (field !== f) return 'fa-light fa-sort text-gray-300';
      return order === 'ASC' ? 'fa-solid fa-caret-up text-blue-500' : 'fa-solid fa-caret-down text-blue-500';
    };
    return {
      EVENT_NAME: getIcon('EVENT_NAME'),
      EVENT_START_DATE: getIcon('EVENT_START_DATE'),
      EVENT_CITY: getIcon('EVENT_CITY'),
    };
  });

  protected readonly eventsWithActions = computed<FoundationEventWithActions[]>(() => {
    const isPast = this.isPastEvents();
    return this.eventsResponse().data.map((event) => {
      const displayStatus = this.mapFoundationEventStatus(event.status);
      return {
        ...event,
        displayStatus,
        actionLabel: isPast ? 'View Recap' : 'View Details',
        isOutlined: !isPast,
      };
    });
  });

  /**
   * Event-service-only rows are pinned above the page: the paginator renders only `rows` entries, so among them each would
   * push a warehouse row out of sight. With no warehouse rows there is no paginator, and they are the table's rows.
   */
  protected readonly rows = computed(() => {
    const all = this.eventsWithActions();
    const listed = all.filter((event) => !event.servedOnly);
    return listed.length ? { value: listed, pinned: all.filter((event) => event.servedOnly) } : { value: all, pinned: undefined };
  });

  protected onPageChange(event: { first: number; rows: number }): void {
    this.pageChange.emit({ offset: event.first, pageSize: event.rows });
  }

  protected onHeaderClick(field: string): void {
    this.sortChange.emit({ field });
  }

  private mapFoundationEventStatus(raw: string | null): string | null {
    switch (raw) {
      case FoundationEventStatus.ACTIVE:
        return FoundationEventStatus.REGISTRATION_OPEN;
      case FoundationEventStatus.PENDING:
      case FoundationEventStatus.PLANNED:
        return FoundationEventStatus.COMING_SOON;
      default:
        return raw;
    }
  }
}
