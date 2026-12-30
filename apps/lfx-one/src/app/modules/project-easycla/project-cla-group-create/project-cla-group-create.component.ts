// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, ChangeDetectionStrategy, Component, computed, ElementRef, inject, Injector, PLATFORM_ID, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import type { Params } from '@angular/router';
import {
  PROJECT_CLA_CREATE_COPY,
  PROJECT_CLA_ERROR_MESSAGES,
  PROJECT_CLA_PAGE_COPY,
  PROJECT_CLA_WIZARD_COPY,
  PROJECT_CLA_WIZARD_LOADING_STATE as LOADING,
  PROJECT_EASYCLA_LIST_ROUTE,
} from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type { Project, ProjectClaWizardContext, ProjectClaWizardPageState, ProjectClaWizardStep } from '@lfx-one/shared/interfaces';
import { projectClaCreateState } from '@lfx-one/shared/utils';
import type { MenuItem } from 'primeng/api';
import { catchError, combineLatest, map, Observable, of, startWith, switchMap } from 'rxjs';

import { BreadcrumbComponent } from '@components/breadcrumb/breadcrumb.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { UserService } from '@services/user.service';

import { projectClaWizardFailureState, projectNotActiveDetail } from '../project-easycla.utils';
import { ProjectClaWizardDetailsStepComponent } from './components/project-cla-wizard-details-step/project-cla-wizard-details-step.component';
import { ProjectClaWizardStepperComponent } from './components/project-cla-wizard-stepper/project-cla-wizard-stepper.component';
import { ProjectClaWizardTemplateStepComponent } from './components/project-cla-wizard-template-step/project-cla-wizard-template-step.component';

@Component({
  selector: 'lfx-project-cla-group-create',
  imports: [
    BreadcrumbComponent,
    EmptyStateComponent,
    PageHeaderComponent,
    ProjectClaWizardDetailsStepComponent,
    ProjectClaWizardStepperComponent,
    ProjectClaWizardTemplateStepComponent,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-cla-group-create.component.html',
})
export class ProjectClaGroupCreateComponent {
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly formBuilder = inject(NonNullableFormBuilder);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly projectEasycla = inject(ProjectEasyclaService);
  private readonly userService = inject(UserService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  /** The entries live here, not in the steps, so they survive going back and forth. */
  protected readonly form = this.formBuilder.group({
    name: '',
    description: '',
    iclaEnabled: false,
    cclaEnabled: false,
    templateId: '',
    contactEmail: '',
  });

  protected readonly step = signal<ProjectClaWizardStep>('details');
  private readonly attempt = signal(0);
  private enteredForProjectUid = '';

  protected readonly copy = PROJECT_CLA_WIZARD_COPY;
  protected readonly pageCopy = PROJECT_CLA_PAGE_COPY;
  protected readonly staffOnly = PROJECT_CLA_CREATE_COPY.staffOnly;
  protected readonly unavailableSubtitle = PROJECT_CLA_ERROR_MESSAGES.unavailable;
  protected readonly listRoute = PROJECT_EASYCLA_LIST_ROUTE;

  /** `activeProject` keeps the previous project's record until a switch's lookup answers, so it only counts once its uid matches. */
  protected readonly project = computed((): Project | null => {
    const project = this.projectContextService.activeProject();
    return project?.uid && project.uid === this.projectContextService.activeContextUid() ? project : null;
  });

  /** The selected project's lookup has answered with no record, which `activeProject` alone cannot tell from loading. */
  private readonly projectLookupFailed = computed(
    (): boolean =>
      !this.project() &&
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

  /** The leave confirmation comes with Finish: until then nothing is lost that the user cannot type again. */
  public canLeave(): boolean {
    return true;
  }

  protected leave(): void {
    void this.router.navigate(PROJECT_EASYCLA_LIST_ROUTE, { queryParams: this.projectQueryParams() });
  }

  /** A step change removes the step that held the clicked button, so the new one starts at the top with the focus on its place in the steps. */
  protected goToStep(step: ProjectClaWizardStep): void {
    this.step.set(step);
    afterNextRender(() => this.focusCurrentStep(), { injector: this.injector });
  }

  protected retry(): void {
    const projectUid = this.project()?.uid;
    if (projectUid) {
      this.projectEasycla.refreshAccess(projectUid);
    } else {
      this.projectContextService.refreshActiveProject(this.projectContextService.activeContextUid());
    }
    this.attempt.update((count) => count + 1);
  }

  private initState(): Signal<ProjectClaWizardPageState> {
    return toSignal(
      combineLatest([toObservable(this.project), toObservable(this.projectLookupFailed), toObservable(this.attempt)]).pipe(
        switchMap(([project, lookupFailed]) => {
          this.startOverFor(project);
          return this.load(project, lookupFailed);
        })
      ),
      { initialValue: LOADING }
    );
  }

  /** Entries belong to one project: the name, the template and the contact email must not follow the user to another one. */
  private startOverFor(project: Project | null): void {
    if (!project?.uid || project.uid === this.enteredForProjectUid) return;
    if (this.enteredForProjectUid) {
      this.form.reset();
      this.step.set('details');
    }
    this.enteredForProjectUid = project.uid;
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
        return this.projectEasycla
          .getClaGroupWizard(project.uid)
          .pipe(map((context): ProjectClaWizardPageState => (context.blocked ? { kind: 'blocked', reason: context.blocked } : { kind: 'ready', context })));
      }),
      catchError((error: unknown) => {
        const httpError = error instanceof HttpErrorResponse ? error : null;
        console.error('Failed to load the Create CLA Group wizard:', httpError?.status ?? 'unknown', httpError?.message ?? String(error));
        return of(projectClaWizardFailureState(error));
      }),
      startWith(LOADING)
    );
  }
}
