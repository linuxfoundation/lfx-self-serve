// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, Component, computed, ElementRef, inject, Injector, signal, Signal, viewChild, WritableSignal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { StatCardGridComponent } from '@components/stat-card-grid/stat-card-grid.component';
import { COMMITTEE_LABEL, MAILING_LIST_LABEL } from '@lfx-one/shared/constants';
import { MailingListMemberDeliveryMode } from '@lfx-one/shared/enums';
import {
  CommitteeReference,
  FilterOption,
  FilterPillOption,
  GroupsIOMailingList,
  InheritedGroupsIOService,
  MailingListTableRowVm,
  MyMailingList,
  ProjectContext,
  StatCardItem,
} from '@lfx-one/shared/interfaces';
import { LensService } from '@services/lens.service';
import { MailingListService } from '@services/mailing-list.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { OpenIntercomDirective } from '@shared/directives/open-intercom.directive';
import { MessageService } from 'primeng/api';
import { SkeletonModule } from 'primeng/skeleton';
import { BehaviorSubject, catchError, combineLatest, debounceTime, distinctUntilChanged, finalize, merge, of, startWith, Subject, switchMap, tap } from 'rxjs';

import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { MailingListTableComponent } from '../components/mailing-list-table/mailing-list-table.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';

@Component({
  selector: 'lfx-mailing-list-dashboard',
  imports: [
    ButtonComponent,
    CardComponent,
    MailingListTableComponent,
    ReactiveFormsModule,
    EmptyStateComponent,
    StatCardGridComponent,
    SkeletonModule,
    OpenIntercomDirective,
    PageHeaderComponent,
  ],
  templateUrl: './mailing-list-dashboard.component.html',
  styleUrl: './mailing-list-dashboard.component.scss',
})
export class MailingListDashboardComponent {
  // Private injections
  private readonly projectContextService = inject(ProjectContextService);
  private readonly mailingListService = inject(MailingListService);
  private readonly personaService = inject(PersonaService);
  private readonly router = inject(Router);
  private readonly lensService = inject(LensService);
  private readonly messageService = inject(MessageService);
  private readonly injector = inject(Injector);

  private readonly membershipContent = viewChild<ElementRef<HTMLElement>>('membershipContent');
  private readonly membershipRetry = viewChild<ButtonComponent, ElementRef<HTMLElement>>('membershipRetry', { read: ElementRef });

  // Protected constants
  protected readonly mailingListLabel = MAILING_LIST_LABEL.singular;
  protected readonly mailingListLabelPlural = MAILING_LIST_LABEL.plural;

  // Form
  public searchForm: FormGroup = this.initializeSearchForm();

  // Simple WritableSignals
  public mailingListsLoading = signal<boolean>(true);
  public servicesLoaded = signal<boolean>(false);
  public refresh = new BehaviorSubject<void>(undefined);
  /** Re-reads memberships only, so a Retry does not swap the page for the project-list spinner and drop focus. */
  private readonly membershipReload = new Subject<void>();

  // Signals derived from form control valueChanges
  private readonly searchTerm: Signal<string> = this.initSearchTerm();
  private readonly committeeFilter: Signal<string | null> = this.initCommitteeFilter();
  private readonly statusFilter: Signal<string | null> = this.initStatusFilter();

  // Lens
  public readonly isMeLens: Signal<boolean> = computed(() => this.lensService.activeLens() === 'me');
  protected readonly personaLoaded = this.personaService.personaLoaded;
  public showFoundationFilter: Signal<boolean> = computed(() => this.isMeLens() && this.personaService.hasBoardRole() && this.foundationOptions().length > 1);
  public showProjectFilter: Signal<boolean> = computed(() => this.isMeLens() && this.personaService.hasProjectRole() && this.projectOptions().length > 1);
  public myMailingListsLoading = signal<boolean>(true);
  public myMailingListsError = signal<boolean>(false);

  // Foundation + Project filter (Me lens only)
  public foundationFilter: WritableSignal<string | null> = signal<string | null>(null);
  public projectFilter: WritableSignal<string | null> = signal<string | null>(null);
  public foundationOptions: Signal<{ label: string; value: string | null }[]> = this.initializeFoundationOptions();
  public projectOptions: Signal<{ label: string; value: string | null }[]> = this.initializeProjectOptions();

  // Complex computed/toSignal signals
  public readonly project: Signal<ProjectContext | null> = this.initProject();
  protected readonly canWrite = this.projectContextService.canWrite;
  /** Readers lose Join on listed mailing lists when memberships fail to load; maintainers, board members and empty projects never show Join, so they need no notice. */
  protected readonly showMembershipNotice: Signal<boolean> = computed(
    () =>
      !this.isMeLens() &&
      this.myMailingListsError() &&
      this.mailingLists().length > 0 &&
      !this.canWrite() &&
      this.personaService.currentPersona() !== 'board-member'
  );
  public readonly mailingLists: Signal<GroupsIOMailingList[]> = this.initMailingLists();
  private readonly indexedMyMailingLists = this.initMyMailingLists();
  public readonly myMailingLists: Signal<MyMailingList[]> = computed(() => this.mailingListService.withPendingSelfMemberships(this.indexedMyMailingLists()));
  public readonly myMailingListUids: Signal<Set<string>> = computed(() => new Set(this.myMailingLists().map((ml) => ml.uid)));
  public readonly committeeOptions: Signal<FilterOption[]> = this.initCommitteeOptions();
  public readonly statusOptions: Signal<FilterPillOption[]> = this.initStatusOptions();
  public readonly filteredMailingLists: Signal<GroupsIOMailingList[]> = this.initFilteredMailingLists();
  protected readonly isFiltered = computed(
    () => !!this.searchTerm() || !!this.committeeFilter() || !!this.statusFilter() || !!this.foundationFilter() || !!this.projectFilter()
  );
  public readonly totalMailingLists: Signal<number> = this.initTotalMailingLists();
  public readonly publicMailingLists: Signal<number> = this.initPublicMailingLists();
  public readonly totalSubscribers: Signal<number> = this.initTotalSubscribers();
  public readonly myTotalMailingLists: Signal<number> = this.initMyTotalMailingLists();
  public readonly myPublicMailingLists: Signal<number> = this.initMyPublicMailingLists();
  public readonly myOnDigest: Signal<number> = this.initMyOnDigest();
  // Stat card arrays consumed by <lfx-stat-card-grid>
  public readonly foundationStatCards: Signal<StatCardItem[]> = this.initFoundationStatCards();
  public readonly myStatCards: Signal<StatCardItem[]> = this.initMyStatCards();
  public readonly availableServices: Signal<InheritedGroupsIOService[]> = this.initServices();
  public readonly hasNoServices: Signal<boolean> = this.initHasNoServices();
  public readonly showNoServicesState: Signal<boolean> = this.initShowNoServicesState();
  protected readonly canCreateMailingList: Signal<boolean> = computed(() => this.canWrite() && !this.hasNoServices());

  /**
   * Open create mailing list dialog/page
   */
  public openCreateDialog(): void {
    const uid = this.project()?.uid;
    if (!uid) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Warning',
        detail: 'Please select a project first',
      });
      return;
    }

    this.router.navigate(['/mailing-lists/create']);
  }

  /**
   * Refresh mailing lists data
   */
  public refreshMailingLists(): void {
    this.mailingListsLoading.set(true);
    this.refresh.next();
  }

  public onMailingListClick(mailingList: MailingListTableRowVm): void {
    // Canonical tier-prefixed view link comes pre-computed on the row VM, flat fallback included (GH-1567).
    this.router.navigate(mailingList.viewCommands, {
      queryParams: mailingList.linkQueryParams,
      state: { backLabel: this.mailingListLabelPlural, fromMeLens: this.isMeLens() },
    });
  }

  /**
   * Handle foundation filter change
   */
  public onFoundationFilterChange(value: string | null): void {
    this.foundationFilter.set(value);
    // Reset project filter when foundation changes
    this.projectFilter.set(null);
    this.searchForm.get('projectFilter')?.setValue(null);
  }

  /**
   * Handle project filter change
   */
  public onProjectFilterChange(value: string | null): void {
    this.projectFilter.set(value);
  }

  protected retryMyMailingLists(): void {
    // Move focus before the error branch (and its Retry button) disappears.
    this.membershipContent()?.nativeElement.focus();
    this.membershipReload.next();
  }

  // Private initializer functions
  private initializeSearchForm(): FormGroup {
    return new FormGroup({
      search: new FormControl<string>(''),
      committee: new FormControl<string | null>(null),
      status: new FormControl<string | null>(null),
      foundationFilter: new FormControl<string | null>(null),
      projectFilter: new FormControl<string | null>(null),
    });
  }

  private initSearchTerm(): Signal<string> {
    return toSignal(this.searchForm.get('search')!.valueChanges.pipe(startWith(''), debounceTime(300), distinctUntilChanged()), {
      initialValue: '',
    });
  }

  private initCommitteeFilter(): Signal<string | null> {
    return toSignal(this.searchForm.get('committee')!.valueChanges.pipe(startWith(null)), { initialValue: null });
  }

  private initStatusFilter(): Signal<string | null> {
    return toSignal(this.searchForm.get('status')!.valueChanges.pipe(startWith(null)), { initialValue: null });
  }

  private initProject(): Signal<ProjectContext | null> {
    return computed(() => this.projectContextService.activeContext());
  }

  private initMailingLists(): Signal<GroupsIOMailingList[]> {
    const project$ = toObservable(this.project);
    const lens$ = toObservable(this.lensService.activeLens);

    return toSignal(
      combineLatest([project$, this.refresh, lens$]).pipe(
        switchMap(([project, , lens]) => {
          if (lens === 'me' || !project?.uid) {
            this.mailingListsLoading.set(false);
            return of([]);
          }

          this.mailingListsLoading.set(true);
          return this.mailingListService.getMailingListsByProject(project.uid).pipe(
            catchError(() => of([])),
            finalize(() => this.mailingListsLoading.set(false))
          );
        })
      ),
      { initialValue: [] }
    );
  }

  private initCommitteeOptions(): Signal<FilterOption[]> {
    return computed(() => {
      const mailingListsData = this.isMeLens() ? this.myMailingLists() : this.mailingLists();

      // Collect unique committees from all mailing lists
      const committeeMap = new Map<string, CommitteeReference>();
      mailingListsData.forEach((ml) => {
        if (ml.committees?.length) {
          ml.committees.forEach((committee) => {
            if (committee.uid && committee.name) {
              committeeMap.set(committee.uid, committee);
            }
          });
        }
      });

      // Sort by name
      const sortedCommittees = Array.from(committeeMap.values()).sort((a, b) => (a.name || '').localeCompare(b.name || ''));

      // Create options
      const committeeOptions: FilterOption[] = sortedCommittees.map((committee) => ({
        label: committee.name || committee.uid,
        value: committee.uid,
      }));

      return [{ label: 'All ' + COMMITTEE_LABEL.plural, value: null }, ...committeeOptions];
    });
  }

  private initStatusOptions(): Signal<FilterPillOption[]> {
    return computed(() => {
      const mailingListsData = this.isMeLens() ? this.myMailingLists() : this.mailingLists();

      // Count mailing lists by visibility status
      const publicCount = mailingListsData.filter((ml) => ml.public).length;
      const privateCount = mailingListsData.filter((ml) => !ml.public).length;

      return [
        { id: 'public', label: `Public (${publicCount})`, color: 'green' },
        { id: 'private', label: `Private (${privateCount})`, color: 'purple' },
      ];
    });
  }

  private initFilteredMailingLists(): Signal<GroupsIOMailingList[]> {
    return computed(() => {
      let filtered: GroupsIOMailingList[] = this.isMeLens() ? this.myMailingLists() : this.mailingLists();

      // Apply foundation/project filter (client-side, Me lens only)
      if (this.isMeLens()) {
        const project = this.projectFilter();
        const foundation = this.foundationFilter();
        if (project) {
          filtered = filtered.filter((ml) => ml.project_uid === project);
        } else if (foundation) {
          filtered = filtered.filter((ml) => ml.project_uid === foundation || (ml.parent_project_uid === foundation && !ml.is_foundation));
        }
      }

      // Apply search filter
      const searchTerm = this.searchTerm()?.toLowerCase() || '';
      if (searchTerm) {
        filtered = filtered.filter(
          (mailingList) =>
            mailingList.title.toLowerCase().includes(searchTerm) ||
            mailingList.group_name.toLowerCase().includes(searchTerm) ||
            mailingList.description?.toLowerCase().includes(searchTerm)
        );
      }

      // Apply committee filter
      const committeeUid = this.committeeFilter();
      if (committeeUid) {
        filtered = filtered.filter((mailingList) => mailingList.committees?.some((c) => c.uid === committeeUid));
      }

      // Apply status filter (public/private)
      const status = this.statusFilter();
      if (status) {
        const isPublic = status === 'public';
        filtered = filtered.filter((mailingList) => mailingList.public === isPublic);
      }

      return filtered;
    });
  }

  private initTotalMailingLists(): Signal<number> {
    return computed(() => this.mailingLists().length);
  }

  private initPublicMailingLists(): Signal<number> {
    return computed(() => this.mailingLists().filter((ml) => ml.public).length);
  }

  private initTotalSubscribers(): Signal<number> {
    return computed(() => this.mailingLists().reduce((sum, ml) => sum + (ml.subscriber_count ?? 0), 0));
  }

  private initMyTotalMailingLists(): Signal<number> {
    return computed(() => this.myMailingLists().length);
  }

  private initMyPublicMailingLists(): Signal<number> {
    return computed(() => this.myMailingLists().filter((ml) => ml.public).length);
  }

  private initMyOnDigest(): Signal<number> {
    return computed(() => this.myMailingLists().filter((ml) => ml.my_delivery_mode === MailingListMemberDeliveryMode.DIGEST).length);
  }

  private initFoundationStatCards(): Signal<StatCardItem[]> {
    return computed<StatCardItem[]>(() => [
      { value: this.totalMailingLists(), label: 'Total Mailing Lists', icon: 'fa-light fa-envelope', iconContainerClass: 'bg-gray-200 text-gray-500' },
      { value: this.totalSubscribers(), label: 'Total Subscribers', icon: 'fa-light fa-users', iconContainerClass: 'bg-blue-100 text-blue-600' },
      { value: this.publicMailingLists(), label: 'Public Lists', icon: 'fa-light fa-globe', iconContainerClass: 'bg-emerald-100 text-emerald-600' },
    ]);
  }

  private initMyStatCards(): Signal<StatCardItem[]> {
    return computed<StatCardItem[]>(() => [
      { value: this.myTotalMailingLists(), label: 'Total Mailing Lists', icon: 'fa-light fa-envelope', iconContainerClass: 'bg-gray-200 text-gray-500' },
      { value: this.myOnDigest(), label: 'On Digest', icon: 'fa-light fa-newspaper', iconContainerClass: 'bg-blue-100 text-blue-600' },
      { value: this.myPublicMailingLists(), label: 'Public Lists', icon: 'fa-light fa-globe', iconContainerClass: 'bg-emerald-100 text-emerald-600' },
    ]);
  }

  private initServices(): Signal<InheritedGroupsIOService[]> {
    const project$ = toObservable(this.project);
    const lens$ = toObservable(this.lensService.activeLens);

    return toSignal(
      combineLatest([project$, lens$]).pipe(
        tap(() => this.servicesLoaded.set(false)),
        switchMap(([project, lens]) => {
          if (lens === 'me') {
            this.servicesLoaded.set(true);
            return of([]);
          }

          if (!project) {
            this.servicesLoaded.set(true);
            return of([]);
          }

          return this.mailingListService.getServicesByProject(project.uid).pipe(
            switchMap((services) => {
              if (services.length > 0) {
                return of(services);
              }

              // No services found, check parent project for services (resolved server-side so a project
              // writer without direct access to the parent's service still sees it)
              return this.mailingListService.getInheritedServices(project.uid).pipe(catchError(() => of([] as InheritedGroupsIOService[])));
            }),
            tap(() => this.servicesLoaded.set(true)),
            catchError(() => {
              this.servicesLoaded.set(true);
              return of([]);
            })
          );
        })
      ),
      { initialValue: [] }
    );
  }

  private initHasNoServices(): Signal<boolean> {
    return computed(() => this.servicesLoaded() && this.availableServices().length === 0);
  }

  private initShowNoServicesState(): Signal<boolean> {
    // A non-public service is hidden from non-auditors while its public lists stay readable.
    return computed(() => this.hasNoServices() && this.mailingLists().length === 0);
  }

  private initializeFoundationOptions(): Signal<{ label: string; value: string | null }[]> {
    return computed(() => {
      const items = this.myMailingLists();
      const seen = new Map<string, string>();
      for (const item of items) {
        if (item.is_foundation && item.project_uid && !seen.has(item.project_uid)) {
          seen.set(item.project_uid, item.project_name || item.project_uid);
        }
      }
      const options = [...seen.entries()].map(([uid, name]) => ({ label: name, value: uid })).sort((a, b) => a.label.localeCompare(b.label));
      return [{ label: 'All Foundations', value: null }, ...options];
    });
  }

  private initializeProjectOptions(): Signal<{ label: string; value: string | null }[]> {
    return computed(() => {
      const items = this.myMailingLists();
      const foundation = this.foundationFilter();
      const seen = new Map<string, string>();
      for (const item of items) {
        if (!item.is_foundation && item.project_uid && !seen.has(item.project_uid)) {
          if (foundation && item.parent_project_uid !== foundation) {
            continue;
          }
          seen.set(item.project_uid, item.project_name || item.project_uid);
        }
      }
      const options = [...seen.entries()].map(([uid, name]) => ({ label: name, value: uid })).sort((a, b) => a.label.localeCompare(b.label));
      return [{ label: 'All Projects', value: null }, ...options];
    });
  }

  /**
   * Fetches unconditionally (not gated to Me lens) because `myMailingListUids` — derived from this
   * signal — feeds the Join/Leave state on the Foundation/Project/Org tables too, not just Me lens.
   * The call is shared and cached across lenses, so the first load reuses a fresh cached result;
   * every later `refresh` emission (the table's refreshes after Join and Leave) bypasses the cache
   * (#6982).
   */
  private initMyMailingLists(): Signal<MyMailingList[]> {
    return toSignal(
      merge(this.refresh, this.membershipReload).pipe(
        switchMap((_, index) => {
          this.myMailingListsLoading.set(true);
          this.myMailingListsError.set(false);
          return this.mailingListService.getMyMailingLists({ skipCache: index > 0 }).pipe(
            catchError((error) => {
              console.error('Failed to load my mailing lists', error);
              this.myMailingListsError.set(true);
              afterNextRender(
                () => {
                  const content = this.membershipContent()?.nativeElement;
                  if (content && content.ownerDocument.activeElement === content) {
                    this.membershipRetry()?.nativeElement.querySelector('button')?.focus();
                  }
                },
                { injector: this.injector }
              );
              return of([] as MyMailingList[]);
            }),
            finalize(() => this.myMailingListsLoading.set(false))
          );
        })
      ),
      { initialValue: [] }
    );
  }
}
