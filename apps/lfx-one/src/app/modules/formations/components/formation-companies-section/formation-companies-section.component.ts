// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, ElementRef, inject, input, Signal, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { CardComponent } from '@components/card/card.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { TagComponent } from '@components/tag/tag.component';
import { TableComponent } from '@components/table/table.component';
import {
  FORMATION_COMPANIES_FILTER_ALL,
  FORMATION_COMPANIES_STAFF_NOTE,
  FORMATION_COMPANY_DOMAIN_ONLY_TOOLTIP,
  FORMATION_COMPANY_SOURCE_LABELS,
  FORMATION_COMPANY_ENROLLMENT_LABELS,
  FORMATION_COMPANY_MEMBERSHIP_LABELS,
  FORMATION_COMPANY_SOURCES,
} from '@lfx-one/shared/constants';
import type { FormationCompaniesState, FormationCompanyRow, FormationCompanyView } from '@lfx-one/shared/interfaces';
import { buildFormationCompaniesCsvRows, countFormationCompanies, downloadCsv, formatIsoDateLabel, normalizeCompanyName } from '@lfx-one/shared/utils';
import { FormationService } from '@services/formation.service';
import { SkeletonModule } from 'primeng/skeleton';
import type { TablePageEvent } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';
import { catchError, debounceTime, distinctUntilChanged, exhaustMap, filter, finalize, map, merge, of, startWith, Subject, switchMap, tap } from 'rxjs';

/**
 * "Companies involved in this project" (#5477): one row per company found in the project's committees, last past meetings
 * and mailing lists. Read-only: every value comes from data, nothing here is ticked or edited by hand. The BFF answers 403 to
 * anyone outside the formation team; this section then renders nothing at all.
 */
@Component({
  selector: 'lfx-formation-companies-section',
  imports: [
    ReactiveFormsModule,
    CardComponent,
    EmptyStateComponent,
    InputTextComponent,
    SelectComponent,
    TableComponent,
    TagComponent,
    SkeletonModule,
    TooltipModule,
  ],
  templateUrl: './formation-companies-section.component.html',
})
export class FormationCompaniesSectionComponent {
  private readonly formationService = inject(FormationService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly projectUid = input.required<string>();

  protected readonly sourceLabels = FORMATION_COMPANY_SOURCE_LABELS;
  protected readonly domainOnlyTooltip = FORMATION_COMPANY_DOMAIN_ONLY_TOOLTIP;
  protected readonly staffNote = FORMATION_COMPANIES_STAFF_NOTE;
  protected readonly filterForm = new FormGroup({
    search: new FormControl<string>('', { nonNullable: true }),
    foundIn: new FormControl<string>(FORMATION_COMPANIES_FILTER_ALL, { nonNullable: true }),
    membership: new FormControl<string>(FORMATION_COMPANIES_FILTER_ALL, { nonNullable: true }),
  });
  protected readonly foundInOptions = [
    { label: 'All sources', value: FORMATION_COMPANIES_FILTER_ALL },
    ...FORMATION_COMPANY_SOURCES.map((source) => ({ label: FORMATION_COMPANY_SOURCE_LABELS[source], value: source })),
  ];
  protected readonly membershipOptions = [
    { label: 'All companies', value: FORMATION_COMPANIES_FILTER_ALL },
    { label: 'LF members', value: 'member' },
    { label: 'Not a member', value: 'not_member' },
  ];

  private readonly retry$ = new Subject<void>();
  protected readonly retrying = signal(false);
  protected readonly retryFailed = signal(false);
  private readonly retryButton = viewChild<ElementRef<HTMLButtonElement>>('retryButton');
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  private readonly state: Signal<FormationCompaniesState> = toSignal(
    toObservable(this.projectUid).pipe(
      distinctUntilChanged(),
      switchMap((uid) =>
        merge(
          this.formationService.getFormationCompanies(uid).pipe(
            map((data): FormationCompaniesState => ({ status: 'ready', data })),
            catchError((error: unknown) => of(this.toFailedState(error)))
          ),
          this.retry$.pipe(exhaustMap(() => this.refetch(uid)))
        ).pipe(startWith<FormationCompaniesState>({ status: 'loading' }))
      )
    ),
    { initialValue: { status: 'loading' } satisfies FormationCompaniesState }
  ) as Signal<FormationCompaniesState>;

  private readonly filters = toSignal(
    this.filterForm.valueChanges.pipe(debounceTime(150), takeUntilDestroyed(this.destroyRef), startWith(this.filterForm.getRawValue())),
    { initialValue: this.filterForm.getRawValue() }
  );

  /** Offset of the first visible row. Reset to the first page whenever search or a filter changes, so a narrower list never lands on an empty page. */
  protected readonly first = signal(0);
  private readonly resetPageOnFilter = this.filterForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.first.set(0));

  protected readonly hidden = computed(() => this.state().status === 'hidden');
  protected readonly loading = computed(() => this.state().status === 'loading');
  protected readonly failed = computed(() => this.state().status === 'error');
  private readonly data = computed(() => {
    const state = this.state();
    return state.status === 'ready' ? state.data : null;
  });

  /** True when a lookup or read was cut short, so the list or its values are not final (#7820, #7867). */
  protected readonly partial = computed(() => this.data()?.partial ?? false);
  /** People whose company lookup was cut short (#7820); 0 when the list is final. */
  protected readonly unmatched = computed(() => (this.data()?.partial ? this.data()!.unmatched_members : 0));
  protected readonly allRows = computed<FormationCompanyRow[]>(() => this.data()?.rows ?? []);
  protected readonly meetingsWindow = computed(() => this.data()?.meetings_window ?? 0);
  /** The cards count every company on the project; the table below them narrows by search and filters. */
  protected readonly counts = computed(() => this.data()?.counts ?? countFormationCompanies([]));
  protected readonly isFiltered = computed(() => {
    const { search, foundIn, membership } = this.filters();
    return !!search?.trim() || foundIn !== FORMATION_COMPANIES_FILTER_ALL || membership !== FORMATION_COMPANIES_FILTER_ALL;
  });
  protected readonly rows = computed<FormationCompanyRow[]>(() => {
    const { search, foundIn, membership } = this.filters();
    const needle = normalizeCompanyName(search);
    return this.allRows().filter(
      (row) =>
        (!needle || normalizeCompanyName(row.name).includes(needle)) &&
        (foundIn === FORMATION_COMPANIES_FILTER_ALL || row.found_in.some((source) => source === foundIn)) &&
        (membership === FORMATION_COMPANIES_FILTER_ALL || row.lf_membership.status === membership)
    );
  });

  /** The rows as rendered, each with its labels computed once rather than on every change-detection pass. */
  protected readonly viewRows = computed<FormationCompanyView[]>(() =>
    this.rows().map((row) => ({
      ...row,
      found_in_label: row.found_in.map((source) => FORMATION_COMPANY_SOURCE_LABELS[source]).join(' · '),
      enrollment_label: FORMATION_COMPANY_ENROLLMENT_LABELS[row.enrollment.status],
      membership_label: [FORMATION_COMPANY_MEMBERSHIP_LABELS[row.lf_membership.status], row.lf_membership.level ? `(${row.lf_membership.level})` : '']
        .filter(Boolean)
        .join(' '),
      enrollment_date_label: row.enrollment.date ? formatIsoDateLabel(row.enrollment.date) : '',
    }))
  );

  /** A count over an incomplete read is null and has no card (#7867). */
  protected readonly cards = computed(() =>
    [
      { key: 'companies', label: 'Companies involved', value: this.counts().companies },
      { key: 'signed', label: 'Fully signed', value: this.counts().fully_signed },
      { key: 'not-members', label: 'Not an LF member yet', value: this.counts().not_member },
      { key: 'mailing-list', label: 'On the mailing list', value: this.counts().on_mailing_list },
      { key: 'meetings', label: 'Attending meetings', value: this.counts().attending_meetings },
      { key: 'members', label: 'LF members', value: this.counts().lf_members },
    ].filter((card) => card.value !== null)
  );

  protected retry(): void {
    this.retry$.next();
  }

  protected onPage(event: TablePageEvent): void {
    this.first.set(event.first);
  }

  protected resetFilters(): void {
    this.filterForm.reset({ search: '', foundIn: FORMATION_COMPANIES_FILTER_ALL, membership: FORMATION_COMPANIES_FILTER_ALL });
  }

  /** Downloads the rows currently shown (every page). `downloadCsv` is browser-only and a no-op on the server. */
  protected exportCsv(): void {
    const filename = this.partial() ? 'formation-companies-partial.csv' : 'formation-companies.csv';
    downloadCsv(filename, buildFormationCompaniesCsvRows(this.rows(), FORMATION_COMPANY_SOURCE_LABELS, this.meetingsWindow()));
  }

  private toFailedState(error: unknown): FormationCompaniesState {
    return error instanceof HttpErrorResponse && error.status === 403 ? { status: 'hidden' } : { status: 'error' };
  }

  /** A retry keeps the list on screen while it runs, and keeps it if it fails; only a 403 takes it away. */
  private refetch(uid: string) {
    this.retrying.set(true);
    this.retryFailed.set(false);
    return this.formationService.getFormationCompanies(uid).pipe(
      map((data): FormationCompaniesState => ({ status: 'ready', data })),
      catchError((error: unknown) => {
        // The status only: the error can carry the request and response.
        console.error('Formation companies retry failed', error instanceof HttpErrorResponse ? error.status : 'unknown');
        return of(this.toFailedState(error));
      }),
      tap((state) => {
        if (state.status === 'error') this.retryFailed.set(true);
        // The refreshed list can be a different length, so an old page offset may point past its end.
        if (state.status === 'ready') this.first.set(0);
        // The Retry button goes away with a complete list, so focus on it moves to the heading; focus elsewhere is left alone.
        if (state.status === 'ready' && !state.data.partial && this.retryButton()?.nativeElement.contains(document.activeElement)) {
          this.heading()?.nativeElement.focus();
        }
      }),
      filter((state) => state.status !== 'error'),
      finalize(() => this.retrying.set(false))
    );
  }
}
