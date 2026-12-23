// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, model, Signal, signal, viewChild } from '@angular/core';
import { MEETING_TYPE_OPTIONS, MEETINGS_HOME_DEFAULT_FILTERS, MEETINGS_HOME_RSVP_FILTER_OPTIONS, PHONE_MEDIA_QUERY } from '@lfx-one/shared/constants';
import { FilterOption, MeetingDashboardView, MeetingHomeRow, MeetingRollupFilterOptions, MeetingsHomeFilters, UiFocusable } from '@lfx-one/shared/interfaces';
import { countAppliedMeetingFilters, getMeetingGroupCategories, getMeetingGroupType, getMeetingGroupTypes } from '@lfx-one/shared/utils';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiMenuSeparatorComponent } from '@shared/uikit/menu/menu-separator.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectSlotDirective } from '@shared/uikit/select/select-slot.directive';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiToggleComponent } from '@shared/uikit/toggle/toggle.component';
import { injectIsMobileViewport } from '@shared/utils/mobile-viewport.util';

import { MeetingsHomeFeed } from '../../services/meetings-home-feed';

/**
 * Filters button of the meetings home page, with the applied-filter count, and its popover.
 * @description Each change applies at once; the footer's Reset Filters shows only while a filter is applied. Upcoming has Foundation,
 * Project, Meeting type, RSVP and two switches; Past has Foundation, Project and Meeting type. Foundation and Project options come from the tab's
 * unfiltered rows; Meeting type lists every selectable type. Project has a search field.
 * Foundation shows for board personas and Project for project personas, each only with an option; a foundation narrows Project to its children.
 * Without the Foundation field, Project lists foundations too. A project or foundation's list hides Foundation, Project, RSVP and the switches,
 * and instead has Project (foundations only), Group and Group type, from the projects and groups in scope plus those on the rows, and Meeting type.
 */
@Component({
  selector: 'lfx-meetings-filters',
  imports: [
    UiButtonComponent,
    UiBadgeComponent,
    UiSelectComponent,
    UiSelectSlotDirective,
    UiOptionComponent,
    UiSearchInputComponent,
    UiToggleComponent,
    UiMenuSeparatorComponent,
  ],
  templateUrl: './meetings-filters.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
})
export class MeetingsFiltersComponent implements UiFocusable {
  private readonly personaService = inject(PersonaService);
  private readonly projectContext = inject(ProjectContextService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly button = viewChild(UiButtonComponent);
  private readonly phone = injectIsMobileViewport(PHONE_MEDIA_QUERY);
  // A project or foundation's list has no cross-project or RSVP filters.
  protected readonly projectScope = inject(MeetingsHomeFeed, { optional: true })?.scope === 'project';

  public readonly tab = input.required<MeetingDashboardView>();
  /** The tab's rows before search and filters. */
  public readonly rows = input.required<MeetingHomeRow[]>();
  /** Projects and groups in scope, with group categories; groups without one take a type read from their name. */
  public readonly scopeOptions = input<MeetingRollupFilterOptions>({ projects: [], groups: [], complete: false });

  /** Applied filters; emits on every change in the popover. */
  public readonly filters = model.required<MeetingsHomeFilters>();

  protected readonly rsvpOptions = MEETINGS_HOME_RSVP_FILTER_OPTIONS;
  protected readonly projectQuery = signal('');
  /** 344px, or the full width of the toolbar row it ends on phones. */
  protected readonly panelWidth = signal(344);

  protected readonly appliedCount: Signal<number> = computed(() => countAppliedMeetingFilters(this.filters()));
  protected readonly buttonLabel: Signal<string> = computed(() => (this.appliedCount() ? `Filters, ${this.appliedCount()} applied` : ''));
  protected readonly foundationOptions: Signal<FilterOption<string>[]> = this.initFoundationOptions();
  protected readonly showFoundation: Signal<boolean> = computed(
    () => !this.projectScope && this.personaService.hasBoardRole() && this.foundationOptions().length > 0
  );
  protected readonly projectOptions: Signal<FilterOption<string>[]> = this.initProjectOptions();
  protected readonly showProject: Signal<boolean> = computed(
    () => !this.projectScope && this.personaService.hasProjectRole() && this.projectOptions().length > 0
  );
  protected readonly projectMatches: Signal<FilterOption<string>[]> = this.initProjectMatches();
  /** A foundation, or a project whose tree or rows span sub-projects. */
  protected readonly showScopeProject: Signal<boolean> = computed(
    () => this.projectScope && (this.projectContext.isFoundationContext() || this.scopeProjectOptions().length > 1)
  );
  protected readonly scopeProjectOptions: Signal<FilterOption<string>[]> = this.initScopeProjectOptions();
  protected readonly groupOptions: Signal<FilterOption<string>[]> = this.initGroupOptions();
  protected readonly groupTypeOptions: Signal<FilterOption<string>[]> = this.initGroupTypeOptions();
  protected readonly meetingTypeOptions: FilterOption<string>[] = MEETING_TYPE_OPTIONS.map(({ label, value }) => ({ label, value }));

  public focus(): void {
    this.button()?.focus();
  }

  protected measurePanel(): void {
    this.panelWidth.set(this.phone() ? (this.host.nativeElement.parentElement?.offsetWidth ?? 344) : 344);
  }

  /** Clears the project when it is not a child of the new foundation. */
  protected setFoundation(value: string | null): void {
    const filters = { ...this.filters(), foundation: value || null };
    if (filters.project && !this.projectRows(filters.foundation).some(({ meeting }) => meeting.project_uid === filters.project)) filters.project = null;
    this.filters.set(filters);
  }

  protected setProject(value: string | null): void {
    this.filters.update((filters) => ({ ...filters, project: value || null }));
  }

  protected setGroup(value: string | null): void {
    this.filters.update((filters) => ({ ...filters, group: value || null }));
  }

  protected setGroupType(value: string | null): void {
    this.filters.update((filters) => ({ ...filters, groupType: value || null }));
  }

  protected setMeetingType(value: string | null): void {
    this.filters.update((filters) => ({ ...filters, meetingType: value || null }));
  }

  protected setRsvp(value: string | null): void {
    const option = this.rsvpOptions.find((item) => item.value === value);
    this.filters.update((filters) => ({ ...filters, rsvp: option?.value ?? 'all' }));
  }

  protected setOrganizedByMe(organizedByMe: boolean): void {
    this.filters.update((filters) => ({ ...filters, organizedByMe }));
  }

  protected setHideDeclined(hideDeclined: boolean): void {
    this.filters.update((filters) => ({ ...filters, hideDeclined }));
  }

  protected reset(close: () => void): void {
    this.filters.set(MEETINGS_HOME_DEFAULT_FILTERS);
    close();
  }

  private initFoundationOptions(): Signal<FilterOption<string>[]> {
    return computed(() => this.entityOptions(this.rows().filter(({ meeting }) => meeting.is_foundation)));
  }

  /** Non-foundation projects, only the picked foundation's children when one is picked; foundations too while Foundation is hidden. */
  private initProjectOptions(): Signal<FilterOption<string>[]> {
    return computed(() => {
      return this.entityOptions(this.projectRows(this.filters().foundation));
    });
  }

  private projectRows(foundation: string | null): MeetingHomeRow[] {
    const withFoundations = !this.showFoundation();
    return this.rows().filter(
      ({ meeting }) => (withFoundations || !meeting.is_foundation) && (!foundation || (meeting.parent_project_uid === foundation && !meeting.is_foundation))
    );
  }

  private initProjectMatches(): Signal<FilterOption<string>[]> {
    return computed(() => {
      const query = this.projectQuery().trim().toLowerCase();
      return query ? this.projectOptions().filter((option) => option.label.toLowerCase().includes(query)) : this.projectOptions();
    });
  }

  /** The foundation's or project's tree in scope, plus any project on the rows that the scope misses. */
  private initScopeProjectOptions(): Signal<FilterOption<string>[]> {
    return computed(() => {
      if (!this.projectScope) return [];
      const projects = new Map(this.scopeOptions().projects.map(({ uid, name }) => [uid, name] as const));
      for (const { value, label } of this.entityOptions(this.rows())) if (!projects.has(value)) projects.set(value, label);
      return this.sortedOptions(projects);
    });
  }

  /** The groups in scope, so past groups on unloaded pages can be picked, plus any group on the rows. */
  private initGroupOptions(): Signal<FilterOption<string>[]> {
    return computed(() => {
      if (!this.projectScope) return [];
      const groups = new Map(
        this.scopeOptions()
          .groups.filter(({ name }) => name.trim())
          .map(({ uid, name }) => [uid, name.trim()] as const)
      );
      for (const { meeting } of this.rows()) {
        for (const { uid, name } of meeting.committees ?? []) {
          if (uid && name?.trim() && !groups.has(uid)) groups.set(uid, name.trim());
        }
      }
      return this.sortedOptions(groups);
    });
  }

  private initGroupTypeOptions(): Signal<FilterOption<string>[]> {
    return computed(() => {
      if (!this.projectScope) return [];
      const categories = getMeetingGroupCategories(this.scopeOptions().groups);
      const types = new Set([
        ...this.scopeOptions().groups.map((group) => getMeetingGroupType(group.name, group.category)),
        ...this.rows().flatMap(({ meeting }) => getMeetingGroupTypes(meeting, categories)),
      ]);
      return [...types].sort((a, b) => a.localeCompare(b)).map((type) => ({ value: type, label: type }));
    });
  }

  private sortedOptions(labels: Map<string, string>): FilterOption<string>[] {
    return [...labels].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }

  private entityOptions(rows: MeetingHomeRow[]): FilterOption<string>[] {
    const entities = new Map<string, string>();
    for (const { meeting } of rows) {
      if (meeting.project_uid && !entities.has(meeting.project_uid)) entities.set(meeting.project_uid, meeting.project_name || meeting.project_uid);
    }
    return this.sortedOptions(entities);
  }
}
