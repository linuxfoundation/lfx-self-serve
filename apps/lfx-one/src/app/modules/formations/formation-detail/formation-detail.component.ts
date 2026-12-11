// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Component, computed, inject, Signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { TagComponent } from '@components/tag/tag.component';
import { FormationService } from '@services/formation.service';
import { ProjectApplicationService } from '@services/project-application.service';
import { ProjectService } from '@services/project.service';
import { bindLfxDocumentTitle } from '@shared/utils/document-title.util';
import { FORMATION_PIPELINE_COPY, FORMATION_PIPELINE_STAGE_SEVERITY, FORMATION_POST_FORMATION_SUBTITLES } from '@lfx-one/shared/constants';
import type { FormationCardRecord, FormationDetailPageState, FormationPipelineSummary, ProjectApplicationAccessState } from '@lfx-one/shared/interfaces';
import { getFormationStageShortLabel, getPipelineLaunch, getPipelineStageKey, isPostFormationStage } from '@lfx-one/shared/utils';
import { SkeletonModule } from 'primeng/skeleton';
import { MessageService } from 'primeng/api';
import { BehaviorSubject, catchError, combineLatest, distinctUntilChanged, EMPTY, map, of, retry, startWith, Subject, switchMap } from 'rxjs';

import { FormationCardComponent } from '../../dashboards/components/formation-card/formation-card.component';
import { FormationCompaniesSectionComponent } from '../components/formation-companies-section/formation-companies-section.component';
import { FormationPeopleCardComponent } from '../../dashboards/components/formation-people-card/formation-people-card.component';
import { FormationStageStripComponent } from '../components/formation-stage-strip/formation-stage-strip.component';

/**
 * Foundation-lens drill-down for one queue row (`/foundation/formations/:projectSlug`,
 * LFXV2-3386): renders a child project's formation page (header, stage strip and sidebar cards) while the project context — sidebar,
 * `?project=` query param, cookie-persisted selections — stays on the parent foundation. The child
 * is addressed purely by the path param (the `/org/projects/:projectSlug` pattern), never via
 * `ProjectContextService`, which is exactly why this page exists instead of linking the queue rows
 * to `/project/formation?project=<child>` (that route's guard chain would switch the whole context).
 */
@Component({
  selector: 'lfx-formation-detail',
  imports: [
    RouterLink,
    SkeletonModule,
    EmptyStateComponent,
    TagComponent,
    FormationStageStripComponent,
    FormationCardComponent,
    FormationPeopleCardComponent,
    FormationCompaniesSectionComponent,
  ],
  templateUrl: './formation-detail.component.html',
  styleUrl: './formation-detail.component.scss',
})
export class FormationDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly projectService = inject(ProjectService);
  private readonly formationService = inject(FormationService);
  private readonly projectApplicationService = inject(ProjectApplicationService);
  private readonly messageService = inject(MessageService);

  /** Re-fires the project lookup after a transient failure (`loadFailed` Retry). */
  private readonly retry$ = new BehaviorSubject<void>(undefined);

  private readonly projectSlug = toSignal(this.route.paramMap.pipe(map((params) => params.get('projectSlug'))), {
    initialValue: this.route.snapshot.paramMap.get('projectSlug'),
  });
  private readonly state: Signal<FormationDetailPageState> = this.initState();
  /** The project re-read after a stage or legal-entity save, so the header, strip and card show the new stage without the page going back to its skeleton. */
  private readonly saved$ = new Subject<void>();
  private readonly savedProject = toSignal(
    this.saved$.pipe(
      switchMap(() => {
        const slug = this.projectSlug();
        return slug
          ? this.projectService.getProjectStrict(slug).pipe(
              retry(1),
              catchError(() => {
                // The save itself succeeded; say the page could not re-read it instead of silently showing the old stage.
                this.messageService.add({
                  severity: 'warn',
                  summary: 'Saved, but the page could not refresh',
                  detail: 'Reload the page to see the updated stage.',
                });
                return EMPTY;
              })
            )
          : EMPTY;
      })
    ),
    { initialValue: null }
  );
  protected readonly projectLoading = computed(() => this.state().loading);
  protected readonly loadFailed = computed(() => this.state().error);
  protected readonly project = computed(() => {
    const base = this.state().project;
    const fresh = this.savedProject();
    return base && fresh && fresh.uid === base.uid ? fresh : base;
  });
  /** "It has completed formation." for Active, "It has been archived." for Archived: an archived project may never have launched (#5635). */
  protected readonly postFormationSubtitle = computed(
    () => FORMATION_POST_FORMATION_SUBTITLES[this.currentStage()] ?? FORMATION_POST_FORMATION_SUBTITLES['Active']
  );

  /**
   * Which projects get the in-place "formation is over" explanation instead of the formation page: only those that have actually
   * gone Active or Archived (`isPostFormationStage`, LFXV2-3386). The queue excludes `Formation - Disengaged`, which still opens
   * here on purpose: leaving the queue is not the same as losing the record, and a disengaged project stays readable by direct link
   * (GH-2328, GH-2584's sixth criterion). Deliberately NOT `!isFormationStageGate`: that would dead-end unrecognized stages, which
   * GH-2366 keeps visible rather than fail closed. In-place beats bouncing to the project overview, which would also switch context.
   */
  protected readonly postFormation = computed(() => {
    return !!this.project() && isPostFormationStage(this.currentStage());
  });

  /**
   * Expected launch and Formation Lead from the per-uid summary read — the only per-project source. Tagged with the uid it was
   * fetched for so a late response never decorates a different project. `null` when the caller is not on the formation team or
   * LF staff (the read is refused), the project is hidden from them, or the read fails: name and stage still render.
   */
  private readonly summaryReload$ = new BehaviorSubject<void>(undefined);
  private readonly summaryState: Signal<{ uid: string; summary: FormationPipelineSummary | null; failed: boolean } | null> = this.initSummary();
  private readonly activeSummary = computed(() => {
    const loaded = this.summaryState();
    return loaded && loaded.uid === this.project()?.uid ? loaded : null;
  });
  private readonly summary = computed(() => this.activeSummary()?.summary ?? null);
  /** True only for a transient failure (not a refusal or a hidden project), where the header offers a retry. */
  protected readonly summaryFailed = computed(() => this.activeSummary()?.failed === true);

  /** The stage the header and strip show: the project's own stage, re-read after a save. */
  protected readonly currentStage = computed(() => this.project()?.stage || '');
  protected readonly stageLabel = computed(() => getFormationStageShortLabel(this.currentStage()));
  protected readonly stageSeverity = computed(() => {
    const key = getPipelineStageKey(this.currentStage());
    return key ? FORMATION_PIPELINE_STAGE_SEVERITY[key] : 'secondary';
  });
  /** False while the summary is loading and when the read was refused or failed, so the header never claims "Not set" for a value it could not read. */
  protected readonly summaryLoaded = computed(() => !!this.summary());
  protected readonly launch = computed(() => getPipelineLaunch(this.summary()?.announcement_date));
  protected readonly formationLead = computed(() => this.summary()?.formation_lead_name || FORMATION_PIPELINE_COPY.notSet);

  /** Formation-team membership, one read shared with the Formations list; `null` until it answers and `false` for anyone else on error. */
  private readonly access: Signal<ProjectApplicationAccessState | null> = toSignal(this.projectApplicationService.getAccessState(), { initialValue: null });
  /** The caller's `project.writer` flag, from the project read. */
  protected readonly canWrite = computed(() => this.project()?.writer === true);
  /** Edit the stage and legal entity: the project's writer flag and formation-team membership, the pair the BFF re-checks on the write. */
  protected readonly canEditRecord = computed(() => this.canWrite() && this.access()?.isFormationTeam === true);
  /** What the formation card renders. The expected launch is omitted (`undefined`) when the summary read was refused or failed, so the card never claims "Not set". */
  protected readonly cardRecord = computed((): FormationCardRecord | null => {
    const project = this.project();
    if (!project) {
      return null;
    }
    const summary = this.summary();
    return {
      parent_project_uid: project.uid,
      parent_project_slug: project.slug,
      sub_stage_raw: this.currentStage(),
      ...(summary && { announcement_date: summary.announcement_date }),
    };
  });

  public constructor() {
    bindLfxDocumentTitle(computed(() => this.project()?.name));
  }

  protected onRecordSaved(): void {
    this.saved$.next();
    this.summaryReload$.next(undefined);
  }

  protected onRetrySummary(): void {
    this.summaryReload$.next(undefined);
  }

  protected onRetry(): void {
    this.retry$.next(undefined);
  }

  private initState(): Signal<FormationDetailPageState> {
    // Strict slug lookup (`getProjectStrict`, which also never touches ProjectService's global
    // `project` signal): HTTP failures propagate so they can be classified per
    // `newsletter-reader.component.ts`'s pattern — 400/404 is the expected "no such project" path
    // (the not-found branch, matching `projectQueryParamGuard`'s treatment of a bad slug), anything
    // else (gateway 5xx, network) is transient and renders the retryable error state instead of
    // masquerading as a permanent 404. `getProjectStrict` evicts its cache entry on error, so
    // `retry$` genuinely re-fetches.
    return toSignal(
      combineLatest([toObservable(this.projectSlug).pipe(distinctUntilChanged()), this.retry$]).pipe(
        switchMap(([slug]) => {
          if (!slug) {
            return of<FormationDetailPageState>({ loading: false, error: false, project: null });
          }
          return this.projectService.getProjectStrict(slug).pipe(
            map((project): FormationDetailPageState => ({ loading: false, error: false, project })),
            catchError((err: unknown) => {
              const status = (err as { status?: unknown })?.status;
              if (typeof status === 'number' && [400, 404].includes(status)) {
                return of<FormationDetailPageState>({ loading: false, error: false, project: null });
              }
              console.error('[FormationDetail] Failed to load project', err);
              return of<FormationDetailPageState>({ loading: false, error: true, project: null });
            }),
            // Back to the skeleton on every (slug, retry) trigger — without this a retry would
            // leave the error banner up until the re-fetch resolves.
            startWith<FormationDetailPageState>({ loading: true, error: false, project: null })
          );
        })
      ),
      { initialValue: { loading: true, error: false, project: null } }
    );
  }

  private initSummary(): Signal<{ uid: string; summary: FormationPipelineSummary | null; failed: boolean } | null> {
    return toSignal(
      combineLatest([
        toObservable(this.project).pipe(
          map((project) => (project && !isPostFormationStage(project.stage) ? project.uid : null)),
          distinctUntilChanged()
        ),
        this.summaryReload$,
      ]).pipe(
        map(([uid]) => uid),
        switchMap((uid) => {
          if (!uid) {
            return of(null);
          }
          return this.formationService.getFormationPipelineSummary(uid).pipe(
            map((summary) => ({ uid, summary, failed: false })),
            catchError((err: unknown) => of({ uid, summary: null, failed: isTransientFailure(err) }))
          );
        })
      ),
      { initialValue: null }
    );
  }
}

/** A gateway/network failure worth retrying; a 4xx (refused or hidden) is an expected empty state, not an error. */
function isTransientFailure(err: unknown): boolean {
  const status = (err as { status?: unknown })?.status;
  return typeof status !== 'number' || status >= 500 || status === 0;
}
