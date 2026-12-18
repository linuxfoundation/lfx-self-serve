// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { DialogRef } from '@angular/cdk/dialog';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  output,
  Pipe,
  PipeTransform,
  signal,
  Signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { GROUP_SURVEY_STATUS_TONE, GROUP_SURVEY_VIEWS, GROUP_SURVEYS_PAGE_SIZE, SURVEY_STATUS_LABELS, SURVEY_TYPE_LABELS, SurveyStatus } from '@lfx-one/shared';
import {
  GroupListFilterChip,
  GroupListToolbarView,
  GroupSurveyAction,
  GroupSurveyRow,
  Survey,
  SurveyTableRow,
  UiTableColumn,
} from '@lfx-one/shared/interfaces';
import { DueDateLabelColorPipe } from '@pipes/due-date-label-color.pipe';
import { DueDateLabelPipe } from '@pipes/due-date-label.pipe';
import { ScheduledSendTooltipPipe } from '@pipes/scheduled-send-tooltip.pipe';
import { SurveyService } from '@services/survey.service';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiPaginationComponent } from '@shared/uikit/pagination/pagination.component';
import { UiProgressComponent } from '@shared/uikit/progress/progress.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UiTableCellDirective } from '@shared/uikit/table/table-cell.directive';
import { UiTableComponent } from '@shared/uikit/table/table.component';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { ConfirmationService } from 'primeng/api';
import { finalize } from 'rxjs';

import { SurveyResultsDrawerComponent } from '../../../surveys/components/survey-results-drawer/survey-results-drawer.component';
import { SurveysTableComponent } from '../../../surveys/components/surveys-table/surveys-table.component';
import { GroupListToolbarComponent } from '../group-list-toolbar/group-list-toolbar.component';

/** Types a uikit table cell's row back to the Surveys row it was built from. */
@Pipe({ name: 'groupSurveyRow' })
export class GroupSurveyRowPipe implements PipeTransform {
  public transform(row: Record<string, unknown>): GroupSurveyRow {
    return row as GroupSurveyRow;
  }
}

/**
 * Surveys tab of the redesigned group page: the v1 surveys table logic with the list toolbar and a uikit table.
 * @description Inherits search, the Type filter, row building and sorting from `SurveysTableComponent`; adds a Draft view and paging.
 */
@Component({
  selector: 'lfx-group-surveys',
  imports: [
    DatePipe,
    DueDateLabelColorPipe,
    DueDateLabelPipe,
    ScheduledSendTooltipPipe,
    GroupListToolbarComponent,
    GroupSurveyRowPipe,
    SurveyResultsDrawerComponent,
    UiBadgeComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiModalComponent,
    UiOptionComponent,
    UiPaginationComponent,
    UiProgressComponent,
    UiSelectComponent,
    UiSkeletonComponent,
    UiTableCellDirective,
    UiTableComponent,
    UiTooltipDirective,
  ],
  providers: [ConfirmationService],
  templateUrl: './group-surveys.component.html',
  host: { class: 'flex flex-col gap-[16px]', 'data-testid': 'group-surveys' },
})
export class GroupSurveysComponent extends SurveysTableComponent {
  private readonly router = inject(Router);
  private readonly surveyService = inject(SurveyService);
  private readonly modal = inject(UiModalService);
  private readonly toast = inject(UiToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly deleteDialog = viewChild.required<TemplateRef<unknown>>('deleteDialog');
  private dialogRef?: DialogRef<unknown, unknown>;

  /** True while the page re-checks write access before opening the create flow. */
  public readonly creating = input<boolean>(false);
  public readonly create = output<void>();

  protected readonly pageSize = GROUP_SURVEYS_PAGE_SIZE;
  /** What the search field shows; the inherited form holds the debounced copy. */
  protected readonly searchText = signal('');
  protected readonly deleting = signal<Survey | null>(null);
  protected readonly resultsVisible = signal(false);
  protected readonly resultsSurvey = signal<Survey | null>(null);

  protected readonly columns: Signal<UiTableColumn[]> = computed(() => [
    { key: 'name', header: 'Survey Name', minWidth: '200px' },
    { key: 'type', header: 'Survey Type', minWidth: '120px' },
    { key: 'responses', header: 'Responses', minWidth: '120px' },
    { key: 'due', header: 'Due', minWidth: '110px' },
    { key: 'status', header: 'Status', minWidth: '96px' },
    // Fixed width so the buttons line up across rows.
    { key: 'actions', header: '', width: this.hasPMOAccess() ? '148px' : '120px', align: 'end' },
  ]);
  protected readonly views: Signal<GroupListToolbarView[]> = this.initViews();
  protected readonly rows: Signal<GroupSurveyRow[]> = this.initRows();
  /** Back to the first page when the group, view, search or type changes. */
  protected readonly page = linkedSignal({
    source: () => [this.committeeUid(), this.statusTab(), this.searchTerm(), this.typeFilter()],
    computation: () => 0,
  });
  protected readonly pageRows: Signal<GroupSurveyRow[]> = computed(() => {
    const rows = this.rows();
    const last = Math.max(0, Math.ceil(rows.length / this.pageSize) - 1);
    const start = Math.min(this.page(), last) * this.pageSize;
    return rows.slice(start, start + this.pageSize);
  });
  protected readonly filterChips: Signal<GroupListFilterChip[]> = computed(() => {
    const type = this.typeFilter();
    if (type !== 'nps' && type !== 'standard') return [];
    return [{ key: 'type', prefix: 'Type:', label: SURVEY_TYPE_LABELS[type] }];
  });
  protected readonly isSearchedOrFiltered: Signal<boolean> = computed(() => !!this.searchTerm() || !!this.typeFilter());

  public constructor() {
    super();
    this.destroyRef.onDestroy(() => this.closeDialog());
  }

  /** Asks in a uikit modal, then deletes the draft and has the page reload the list. */
  protected override onDeleteSurvey(survey: Survey): void {
    if (this.isDeleting()) return;
    this.closeDialog();
    this.deleting.set(survey);
    this.dialogRef = this.modal.open(this.deleteDialog(), { describedBy: true });
  }

  protected override onViewResults(survey: Survey): void {
    this.resultsSurvey.set(survey);
    this.resultsVisible.set(true);
  }

  protected confirmDelete(): void {
    const survey = this.deleting();
    this.closeDialog();
    if (!survey) return;
    this.isDeleting.set(true);
    this.surveyService
      .deleteSurvey(survey.uid)
      .pipe(
        finalize(() => this.isDeleting.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          this.toast.show({ variant: 'dark', message: 'Survey deleted' });
          this.refresh.emit();
        },
        error: () => this.toast.show({ variant: 'error', message: 'Unable to Delete', description: 'Failed to delete the survey. Please try again.' }),
      });
  }

  protected edit(survey: SurveyTableRow): void {
    void this.router.navigate(survey.editCommands, { queryParams: survey.editQueryParams });
  }

  protected closeDialog(): void {
    this.dialogRef?.close();
    this.dialogRef = undefined;
  }

  protected onView(view: string | null): void {
    const match = GROUP_SURVEY_VIEWS.find((option) => option.value === view);
    if (match) this.onStatusTabChange(match.value);
  }

  protected onSearch(text: string): void {
    this.searchText.set(text);
    this.searchForm.controls.search.setValue(text);
  }

  protected setType(value: string | null): void {
    this.searchForm.controls.surveyType.setValue(value || null);
  }

  protected clearAll(): void {
    this.setType(null);
    this.onSearch('');
    this.onStatusTabChange('all');
  }

  protected activate(row: Record<string, unknown>): void {
    this.onViewResults((row as GroupSurveyRow).survey);
  }

  private initViews(): Signal<GroupListToolbarView[]> {
    return computed(() => {
      const rows = this.rowsBeforeStatusFilter();
      // No counts while the list loads, so the switch never reads 0.
      const count = (value: string) => (this.loading() ? undefined : rows.filter((row) => value === 'all' || row.displayStatus === value).length);
      return GROUP_SURVEY_VIEWS.filter((view) => view.value !== 'draft' || this.hasPMOAccess()).map((view) => ({
        value: view.value,
        label: view.label,
        count: count(view.value),
      }));
    });
  }

  private initRows(): Signal<GroupSurveyRow[]> {
    return computed(() => {
      const view = this.statusTab();
      const manager = this.hasPMOAccess();
      const rows = this.rowsBeforeStatusFilter().filter((row) => view === 'all' || row.displayStatus === view);
      return this.sortSurveys(rows).map((survey) => {
        const draft = survey.displayStatus === SurveyStatus.DRAFT;
        const open = survey.displayStatus === SurveyStatus.OPEN;
        const responded = survey.response_status?.toLowerCase() === 'responded';
        return {
          uid: survey.uid,
          survey,
          typeLabel: this.getSurveyTypeLabel(survey),
          responses: draft ? null : { count: survey.total_responses || 0, of: survey.total_recipients || 0 },
          ...this.status(survey, manager, open, responded),
          action: this.action(survey, manager, responded),
          canDelete: draft && manager,
        };
      });
    });
  }

  /** Members see whether they've answered an open survey; managers see its plain status. */
  private status(survey: SurveyTableRow, manager: boolean, open: boolean, responded: boolean): Pick<GroupSurveyRow, 'statusLabel' | 'statusTone'> {
    if (!manager && open) return responded ? { statusLabel: 'Submitted', statusTone: 'success' } : { statusLabel: 'Open', statusTone: 'warning' };
    return {
      statusLabel: SURVEY_STATUS_LABELS[survey.displayStatus] ?? survey.displayStatus,
      statusTone: GROUP_SURVEY_STATUS_TONE[survey.displayStatus] ?? 'neutral',
    };
  }

  /** v1's row buttons: writers edit drafts, members take open surveys, everyone else reads results. */
  private action(survey: SurveyTableRow, manager: boolean, responded: boolean): GroupSurveyAction | null {
    if (survey.displayStatus === SurveyStatus.DRAFT) return manager || survey.committee_writer === true ? 'edit' : null;
    if (!manager && survey.displayStatus === SurveyStatus.OPEN && survey.survey_link) return responded ? 'update' : 'take';
    if (survey.displayStatus === SurveyStatus.OPEN || survey.displayStatus === SurveyStatus.CLOSED) return 'results';
    return null;
  }
}
