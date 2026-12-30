// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  PLATFORM_ID,
  Signal,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormRecord, NonNullableFormBuilder } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import type { Params } from '@angular/router';
import {
  PROJECT_CLA_CREATE_COPY,
  PROJECT_CLA_DETAIL_TAB_PARAM,
  PROJECT_CLA_ERROR_MESSAGES,
  PROJECT_CLA_PAGE_COPY,
  PROJECT_CLA_WIZARD_COPY,
  PROJECT_CLA_WIZARD_LOADING_STATE as LOADING,
  PROJECT_EASYCLA_LIST_ROUTE,
} from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type {
  Project,
  ProjectClaGroupCreate,
  ProjectClaGroupCreated,
  ProjectClaWizardContext,
  ProjectClaWizardPageState,
  ProjectClaWizardStep,
  ProjectClaWizardSubmitPhase,
} from '@lfx-one/shared/interfaces';
import { claWizardIsGroupLevel, claWizardSelectionError, projectClaCreateState } from '@lfx-one/shared/utils';
import { ConfirmationService, MessageService } from 'primeng/api';
import type { MenuItem } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { catchError, combineLatest, distinctUntilChanged, map, Observable, of, startWith, switchMap, take } from 'rxjs';

import { BreadcrumbComponent } from '@components/breadcrumb/breadcrumb.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { UserService } from '@services/user.service';

import { projectClaCreateFailure, projectClaWizardFailureState, projectNotActiveDetail } from '../project-easycla.utils';
import { ProjectClaWizardDetailsStepComponent } from './components/project-cla-wizard-details-step/project-cla-wizard-details-step.component';
import { ProjectClaWizardProjectsStepComponent } from './components/project-cla-wizard-projects-step/project-cla-wizard-projects-step.component';
import { ProjectClaWizardStepperComponent } from './components/project-cla-wizard-stepper/project-cla-wizard-stepper.component';
import { ProjectClaWizardTemplateStepComponent } from './components/project-cla-wizard-template-step/project-cla-wizard-template-step.component';

@Component({
  selector: 'lfx-project-cla-group-create',
  imports: [
    BreadcrumbComponent,
    ConfirmDialogModule,
    EmptyStateComponent,
    PageHeaderComponent,
    ProjectClaWizardDetailsStepComponent,
    ProjectClaWizardProjectsStepComponent,
    ProjectClaWizardStepperComponent,
    ProjectClaWizardTemplateStepComponent,
    RouterLink,
  ],
  providers: [ConfirmationService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-cla-group-create.component.html',
})
export class ProjectClaGroupCreateComponent {
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private readonly formBuilder = inject(NonNullableFormBuilder);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly projectEasycla = inject(ProjectEasyclaService);
  private readonly userService = inject(UserService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  /** The entries live here, not in the steps, so they survive going back and forth. `projects` gets one control per listed project. */
  protected readonly form = this.formBuilder.group({
    name: '',
    description: '',
    iclaEnabled: false,
    cclaEnabled: false,
    templateId: '',
    contactEmail: '',
    projects: new FormRecord<FormControl<boolean>>({}),
  });

  /** Typed as the record it is: the typed form group reads it back as a plain group, which cannot add or remove controls by name. */
  private readonly projectControls = this.form.controls.projects as FormRecord<FormControl<boolean>>;

  protected readonly step = signal<ProjectClaWizardStep>('details');
  protected readonly submitPhase = signal<ProjectClaWizardSubmitPhase>('idle');
  /** A name EasyCLA refused on Finish as already used. Step 1 shows it as taken until the name changes. */
  protected readonly refusedName = signal('');
  /** A create answer shown above the project table. */
  protected readonly createError = signal<string | null>(null);
  private readonly attempt = signal(0);

  /** The project the wizard works on: the lens project it was opened for. It does not follow every switch, see `holdsEntriesAgainst`. */
  protected readonly project = signal<Project | null>(null);

  protected readonly copy = PROJECT_CLA_WIZARD_COPY;
  protected readonly pageCopy = PROJECT_CLA_PAGE_COPY;
  protected readonly staffOnly = PROJECT_CLA_CREATE_COPY.staffOnly;
  protected readonly unavailableSubtitle = PROJECT_CLA_ERROR_MESSAGES.unavailable;
  protected readonly listRoute = PROJECT_EASYCLA_LIST_ROUTE;

  /** `activeProject` keeps the previous project's record until a switch's lookup answers, so it only counts once its uid matches. */
  private readonly lensProject = computed((): Project | null => {
    const project = this.projectContextService.activeProject();
    return project?.uid && project.uid === this.projectContextService.activeContextUid() ? project : null;
  });

  /** The selected project's lookup has answered with no record, which `activeProject` alone cannot tell from loading. */
  private readonly projectLookupFailed = computed(
    (): boolean =>
      !this.lensProject() &&
      !!this.projectContextService.activeContextUid() &&
      this.projectContextService.activeProjectStageResolved() &&
      this.projectContextService.activeProjectStage() === null
  );

  protected readonly state: Signal<ProjectClaWizardPageState> = this.initState();

  protected readonly detail = computed((): string => {
    const state = this.state();
    return state.kind === 'not-active' || state.kind === 'refused' ? state.detail : '';
  });

  protected readonly blockedDetail = computed((): string => {
    const state = this.state();
    return state.kind === 'blocked' ? this.copy.blocked[state.reason] : '';
  });

  protected readonly context = computed((): ProjectClaWizardContext | null => {
    const state = this.state();
    return state.kind === 'ready' ? state.context : null;
  });

  protected readonly projectQueryParams = computed((): Params => {
    const slug = this.project()?.slug;
    return slug ? { project: slug } : {};
  });

  protected readonly breadcrumbItems = computed((): MenuItem[] => [
    { label: this.copy.breadcrumbRoot, routerLink: PROJECT_EASYCLA_LIST_ROUTE, queryParams: this.projectQueryParams() },
    { label: this.copy.title },
  ]);

  public constructor() {
    if (this.isBrowser) {
      const view = this.document.defaultView;
      const onBeforeUnload = (event: BeforeUnloadEvent): void => this.askBeforeUnload(event);
      view?.addEventListener('beforeunload', onBeforeUnload);
      inject(DestroyRef).onDestroy(() => view?.removeEventListener('beforeunload', onBeforeUnload));
    }
  }

  /** Route guard hook. Nothing is saved before Finish, so leaving with entries asks first; a create in flight has to be waited for. */
  public canLeave(): boolean | Promise<boolean> {
    if (this.submitPhase() === 'submitting') return false;
    if (this.submitPhase() === 'done' || !this.form.dirty) return true;
    return new Promise<boolean>((resolve) => {
      this.confirmationService.confirm({
        header: this.copy.leaveTitle,
        message: this.copy.leaveMessage,
        acceptLabel: this.copy.leaveYes,
        rejectLabel: this.copy.leaveNo,
        acceptButtonStyleClass: 'p-button-sm',
        rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
        accept: () => {
          // "Yes" gives the entries up. If the page stays, for another project on this same route, it follows the lens from here on.
          this.form.markAsPristine();
          if (this.lensProject()?.uid !== this.project()?.uid) this.attempt.update((count) => count + 1);
          resolve(true);
        },
        reject: () => resolve(false),
      });
    });
  }

  /** Go Back on the first step. The route guard asks the cancel question, the same as for the breadcrumb. */
  protected leave(): void {
    void this.router.navigate(PROJECT_EASYCLA_LIST_ROUTE, { queryParams: this.projectQueryParams() });
  }

  /** A step change removes the step that held the clicked button, so the new one starts at the top with the focus on its place in the steps. */
  protected goToStep(step: ProjectClaWizardStep): void {
    this.step.set(step);
    afterNextRender(() => this.focusCurrentStep(), { injector: this.injector });
  }

  protected retry(): void {
    // A wizard that holds its project reads that project again, not the one the sidebar moved to.
    const projectUid = this.holdsEntriesAgainst(this.lensProject()) ? this.project()?.uid : this.lensProject()?.uid;
    if (projectUid) {
      this.projectEasycla.refreshAccess(projectUid);
    } else {
      this.projectContextService.refreshActiveProject(this.projectContextService.activeContextUid());
    }
    this.attempt.update((count) => count + 1);
  }

  protected onFinish(): void {
    const context = this.context();
    if (!context || this.submitPhase() !== 'idle') return;
    const projectUids = this.tickedProjectUids(context);
    if (claWizardSelectionError(context, projectUids) !== null) return;
    if (!claWizardIsGroupLevel(context, projectUids)) {
      this.create(context, projectUids);
      return;
    }
    this.confirmationService.confirm({
      header: this.copy.groupLevelTitle,
      message: this.copy.groupLevelMessage,
      acceptLabel: this.copy.groupLevelAccept,
      rejectLabel: this.copy.cancel,
      acceptButtonStyleClass: 'p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => this.create(context, projectUids),
    });
  }

  private initState(): Signal<ProjectClaWizardPageState> {
    return toSignal(
      combineLatest([toObservable(this.lensProject), toObservable(this.projectLookupFailed), toObservable(this.attempt)]).pipe(
        // A held wizard keeps its own project, so a reload (`attempt`) reads that project again, and a lens switch alone reads nothing.
        map(([lensProject, lookupFailed, attempt]) =>
          this.holdsEntriesAgainst(lensProject) ? { project: this.project(), lookupFailed: false, attempt } : { project: lensProject, lookupFailed, attempt }
        ),
        distinctUntilChanged((before, now) => before.project === now.project && before.lookupFailed === now.lookupFailed && before.attempt === now.attempt),
        switchMap(({ project, lookupFailed }) => {
          this.startOverFor(project);
          return this.load(project, lookupFailed);
        })
      ),
      { initialValue: LOADING }
    );
  }

  /** Reload and tab close ask through the browser's own prompt while there are entries. */
  private askBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.form.dirty || this.submitPhase() === 'done') return;
    event.preventDefault();
    // Older browsers need returnValue set to show the prompt.
    event.returnValue = '';
  }

  /**
   * A project picked in the sidebar reaches the lens before the router asks `canLeave()`. While there are entries, or a
   * create is running, the wizard stays on its project: if the user answers "No", nothing has moved under them, and the
   * answer of a running create lands on the project it was sent for.
   */
  private holdsEntriesAgainst(project: Project | null): boolean {
    const held = this.project();
    return !!held && project?.uid !== held.uid && (this.form.dirty || this.submitPhase() === 'submitting');
  }

  /** Entries belong to one project. A switch the wizard follows starts it over, so nothing typed for one project reaches another. */
  private startOverFor(project: Project | null): void {
    if (!project?.uid) return;
    const previous = this.project();
    this.project.set(project);
    if (!previous || previous.uid === project.uid) return;
    // The record is emptied, not only reset: a control goes back to the value it was made with, which may be a tick.
    for (const projectUid of Object.keys(this.projectControls.controls)) this.projectControls.removeControl(projectUid, { emitEvent: false });
    this.form.reset();
    this.step.set('details');
    this.submitPhase.set('idle');
    this.refusedName.set('');
    this.createError.set(null);
  }

  private focusCurrentStep(): void {
    const current = this.host.querySelector<HTMLElement>('[data-testid="project-cla-wizard-stepper"] [aria-current="step"]');
    if (!current) return;
    // The step's entry in the list is not focusable by itself; only a step change moves focus to it.
    current.setAttribute('tabindex', '-1');
    // To the top first: the sticky header would cover an entry merely scrolled into view.
    document.documentElement.scrollTop = 0;
    current.focus({ preventScroll: true });
  }

  private load(project: Project | null, lookupFailed: boolean): Observable<ProjectClaWizardPageState> {
    if (!this.isBrowser) return of(LOADING);
    if (!project?.uid) return of(lookupFailed ? { kind: 'unavailable' } : LOADING);
    if (project.stage !== ProjectStage.Active) {
      return of({ kind: 'not-active', detail: projectNotActiveDetail(project) });
    }
    return this.projectEasycla.getAccess(project.uid).pipe(
      switchMap((access): Observable<ProjectClaWizardPageState> => {
        // The route guard already checked this; the page checks again because the guard lets server rendering through.
        if (projectClaCreateState(access, this.userService.impersonating()) !== 'enabled') return of({ kind: 'no-access' });
        return this.projectEasycla.getClaGroupWizard(project.uid).pipe(
          map((context): ProjectClaWizardPageState => {
            if (context.blocked) return { kind: 'blocked', reason: context.blocked };
            this.syncProjects(context);
            return { kind: 'ready', context };
          })
        );
      }),
      catchError((error: unknown) => {
        const httpError = error instanceof HttpErrorResponse ? error : null;
        console.error('Failed to load the Create CLA Group wizard:', httpError?.status ?? 'unknown', httpError?.message ?? String(error));
        return of(projectClaWizardFailureState(error));
      }),
      startWith(LOADING)
    );
  }

  /**
   * One control per listed project. A project with no projects under it is ticked from the start, and a project that
   * is no longer free after a reload loses its tick. None of this is an entry of the user, so the form stays pristine.
   */
  private syncProjects(context: ProjectClaWizardContext): void {
    const projects: FormRecord<FormControl<boolean>> = this.projectControls;
    for (const projectUid of Object.keys(projects.controls)) {
      if (!context.rows.some((row) => row.projectUid === projectUid)) projects.removeControl(projectUid, { emitEvent: false });
    }
    for (const row of context.rows) {
      const only = context.rows.length === 1 && row.state === 'free';
      const control = projects.controls[row.projectUid];
      if (!control) projects.addControl(row.projectUid, this.formBuilder.control(only), { emitEvent: false });
      else if (only || (row.state !== 'free' && control.value)) control.setValue(only, { emitEvent: false });
    }
  }

  private tickedProjectUids(context: ProjectClaWizardContext): string[] {
    const ticked = this.projectControls.getRawValue();
    return context.rows.filter((row) => ticked[row.projectUid] === true).map((row) => row.projectUid);
  }

  private create(context: ProjectClaWizardContext, projectUids: string[]): void {
    if (this.submitPhase() !== 'idle') return;
    this.submitPhase.set('submitting');
    this.createError.set(null);
    const value = this.form.getRawValue();
    const body: ProjectClaGroupCreate = {
      name: value.name.trim(),
      description: value.description.trim(),
      iclaEnabled: value.iclaEnabled,
      cclaEnabled: value.cclaEnabled,
      templateId: value.templateId,
      contactEmail: value.contactEmail.trim(),
      projectUids,
    };
    // Not tied to the page's lifetime: EasyCLA creates the CLA Group either way, so the answer is always read.
    this.projectEasycla
      .createClaGroup(context.projectUid, body)
      .pipe(take(1))
      .subscribe({
        next: (created) => this.onCreated(context.projectUid, body.name, created),
        error: (error: unknown) => this.onCreateFailed(body.name, error),
      });
  }

  private onCreated(projectUid: string, name: string, created: ProjectClaGroupCreated): void {
    this.submitPhase.set('done');
    this.projectEasycla.refreshAccess(projectUid);
    if (created.missingDocuments.length === 0) {
      this.messageService.add({ severity: 'success', summary: name, detail: this.copy.created });
    } else {
      const detail = created.missingDocuments.map((claType) => this.copy.missingDocuments[claType]).join(' ');
      this.messageService.add({ severity: 'warn', summary: this.copy.missingDocumentTitle, detail, sticky: true });
    }
    void this.router.navigate(['/project/easycla/cla-groups', created.claGroupId], {
      queryParams: { ...this.projectQueryParams(), [PROJECT_CLA_DETAIL_TAB_PARAM]: 'repositories' },
    });
  }

  private onCreateFailed(name: string, error: unknown): void {
    console.error('Failed to create the CLA Group:', error instanceof HttpErrorResponse ? error.status : 'unknown');
    this.submitPhase.set('idle');
    const failure = projectClaCreateFailure(error);
    switch (failure.kind) {
      case 'name-taken':
        this.refusedName.set(name);
        this.goToStep('details');
        break;
      case 'projects-changed':
        // The projects changed under the user: read them again, which unticks what can no longer be picked.
        this.createError.set(failure.message);
        this.attempt.update((count) => count + 1);
        break;
      case 'no-access':
        this.messageService.add({ severity: 'error', summary: this.copy.blockedTitle, detail: this.staffOnly });
        break;
      default:
        this.createError.set(failure.message);
    }
  }
}
