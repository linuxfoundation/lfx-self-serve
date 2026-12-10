// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Component, computed, inject, Signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { TagComponent } from '@components/tag/tag.component';
import { FormationService } from '@services/formation.service';
import { ProjectService } from '@services/project.service';
import { bindLfxDocumentTitle } from '@shared/utils/document-title.util';
import { ProjectStage } from '@lfx-one/shared/enums';
import { FORMATION_PIPELINE_STAGE_SEVERITY, FORMATION_POST_FORMATION_SUBTITLES } from '@lfx-one/shared/constants';
import type { FormationChecklistResponse, FormationDetailPageState, FormationPipelineSummary } from '@lfx-one/shared/interfaces';
import { getFormationStageShortLabel, getPipelineFormationLead, getPipelineLaunch, getPipelineStageKey, isPostFormationStage } from '@lfx-one/shared/utils';
import { SkeletonModule } from 'primeng/skeleton';
import { BehaviorSubject, catchError, combineLatest, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';

import { FormationCardComponent } from '../../dashboards/components/formation-card/formation-card.component';
import { FormationPeopleCardComponent } from '../../dashboards/components/formation-people-card/formation-people-card.component';
import { FormationStageStripComponent } from '../components/formation-stage-strip/formation-stage-strip.component';

/**
 * Foundation-lens drill-down for one queue row (`/foundation/formations/:projectSlug`,
 * LFXV2-3386): renders a child project's formation page (header and stage strip) while the project context — sidebar,
 * `?project=` query param, cookie-persisted selections — stays on the parent foundation. The child
 * is addressed purely by the path param (the `/org/projects/:projectSlug` pattern), never via
 * `ProjectContextService`, which is exactly why this page exists instead of linking the queue rows
 * to `/project/formation?project=<child>` (that route's guard chain would switch the whole context).
 */
@Component({
  selector: 'lfx-formation-detail',
  imports: [RouterLink, SkeletonModule, EmptyStateComponent, TagComponent, FormationStageStripComponent, FormationCardComponent, FormationPeopleCardComponent],
  templateUrl: './formation-detail.component.html',
  styleUrl: './formation-detail.component.scss',
})
export class FormationDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly projectService = inject(ProjectService);
  private readonly formationService = inject(FormationService);

  /** Re-fires the project lookup after a transient failure (`loadFailed` Retry). */
  private readonly retry$ = new BehaviorSubject<void>(undefined);

  private readonly projectSlug = toSignal(this.route.paramMap.pipe(map((params) => params.get('projectSlug'))), {
    initialValue: this.route.snapshot.paramMap.get('projectSlug'),
  });
  private readonly state: Signal<FormationDetailPageState> = this.initState();
  protected readonly projectLoading = computed(() => this.state().loading);
  protected readonly loadFailed = computed(() => this.state().error);
  protected readonly project = computed(() => this.state().project);
  /**
   * Which projects get the in-place "formation is over" explanation instead of their checklist:
   * only those that have actually gone Active or Archived (`isPostFormationStage`, LFXV2-3386).
   *
   * This used to be described as the exact complement of the queue's row predicate, and since
   * GH-2584 it isn't — the queue now excludes `Formation - Disengaged`, which still opens here.
   * That asymmetry is the point, not drift: leaving the queue is not the same as losing the
   * checklist. A disengaged project's checklist is frozen and its history stays readable by
   * direct link (GH-2328, GH-2584's sixth criterion), so widening this predicate to match the
   * queue would blank exactly the page someone followed a link to read.
   *
   * Still deliberately NOT `!isFormationStageGate` (the `/project/formation` guard's gate): that
   * would dead-end unrecognized stages, which GH-2366 keeps visible rather than fail closed.
   * In-place beats bouncing to the project overview — which would also switch context, the very
   * thing this page avoids.
   */
  /** "It has completed formation." for Active, "It has been archived." for Archived: an archived project may never have launched (#5635). */
  protected readonly postFormationSubtitle = computed(
    () => FORMATION_POST_FORMATION_SUBTITLES[this.project()?.stage ?? ''] ?? FORMATION_POST_FORMATION_SUBTITLES['Active']
  );

  protected readonly postFormation = computed(() => {
    const project = this.project();
    return !!project && isPostFormationStage(project.stage);
  });

  /**
   * Expected launch and Formation Lead from the per-uid summary read — the only per-project source. Tagged with the uid it was
   * fetched for so a late response never decorates a different project. `null` when the caller is not on the formation team or
   * LF staff (the read is refused), the project is hidden from them, or the read fails: name and stage still render.
   */
  private readonly summaryState: Signal<{ uid: string; summary: FormationPipelineSummary | null } | null> = this.initSummary();
  private readonly summary = computed(() => {
    const loaded = this.summaryState();
    return loaded && loaded.uid === this.project()?.uid ? loaded.summary : null;
  });

  /**
   * The stage the header and strip show: the reloaded checklist's raw stage when it is present, so a stage saved from the
   * formation card updates them too (`project()` is read once per slug), else the project's own stage.
   */
  protected readonly currentStage = computed(() => this.activeChecklist()?.formation.sub_stage_raw || this.project()?.stage || '');
  protected readonly stageLabel = computed(() => getFormationStageShortLabel(this.currentStage()));
  protected readonly stageSeverity = computed(() => {
    const key = getPipelineStageKey(this.currentStage());
    return key ? FORMATION_PIPELINE_STAGE_SEVERITY[key] : 'secondary';
  });
  /** False while the summary is loading and when the read was refused or failed, so the header never claims "Not set" for a value it could not read. */
  protected readonly summaryLoaded = computed(() => !!this.summary());
  protected readonly launch = computed(() => getPipelineLaunch(this.summary()?.announcement_date));
  protected readonly formationLead = computed(() => getPipelineFormationLead(this.summary() ?? { formation_lead: null }));

  /** Re-fires the checklist read after the formation card saves (#5134), so the card re-renders the new stage. */
  private readonly checklistReload$ = new BehaviorSubject<void>(undefined);
  /**
   * The checklist response, read only to feed the two sidebar cards — its items are never rendered on this page. Tagged with the
   * slug it was fetched for; `activeChecklist` resolves only on a match, so a switch never pairs the previous child's card with the
   * new project. `null` while loading and when the read fails or 404s (Draft, #5541): the rail is then omitted, as before.
   */
  private readonly checklistState: Signal<{ slug: string; response: FormationChecklistResponse | null } | null> = this.initChecklist();
  protected readonly activeChecklist = computed(() => {
    const loaded = this.checklistState();
    return loaded && loaded.slug === this.project()?.slug ? loaded.response : null;
  });

  public constructor() {
    bindLfxDocumentTitle(computed(() => this.project()?.name));
  }

  protected onRecordSaved(): void {
    this.checklistReload$.next(undefined);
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

  /** A Draft (Prospect) project has no checklist, so the read is skipped (#5541); post-formation projects show the not-in-formation body instead. */
  private hasChecklist(stage: string): boolean {
    return stage !== ProjectStage.Prospect && !isPostFormationStage(stage);
  }

  private initSummary(): Signal<{ uid: string; summary: FormationPipelineSummary | null } | null> {
    return toSignal(
      toObservable(this.project).pipe(
        map((project) => (project && !isPostFormationStage(project.stage) ? project.uid : null)),
        distinctUntilChanged(),
        switchMap((uid) => {
          if (!uid) {
            return of(null);
          }
          return this.formationService.getFormationPipelineSummary(uid).pipe(
            map((summary) => ({ uid, summary })),
            catchError(() => of({ uid, summary: null }))
          );
        })
      ),
      { initialValue: null }
    );
  }

  private initChecklist(): Signal<{ slug: string; response: FormationChecklistResponse | null } | null> {
    return toSignal(
      combineLatest([
        toObservable(this.project).pipe(map((project) => (project && this.hasChecklist(project.stage) ? project.slug : null))),
        this.checklistReload$,
      ]).pipe(
        map(([slug]) => slug),
        switchMap((slug) => {
          if (!slug) {
            return of(null);
          }
          return this.formationService.getQueueFormationChecklist(slug).pipe(
            map((response) => ({ slug, response })),
            catchError(() => of({ slug, response: null }))
          );
        })
      ),
      { initialValue: null }
    );
  }
}
