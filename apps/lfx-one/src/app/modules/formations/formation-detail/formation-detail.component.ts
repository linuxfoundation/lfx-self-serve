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
import { FORMATION_PIPELINE_COPY, FORMATION_PIPELINE_STAGE_SEVERITY, FORMATION_POST_FORMATION_SUBTITLES } from '@lfx-one/shared/constants';
import type { FormationChecklistResponse, FormationDetailPageState, FormationPipelineSummary } from '@lfx-one/shared/interfaces';
import { getFormationStageShortLabel, getPipelineLaunch, getPipelineStageKey, isPostFormationStage } from '@lfx-one/shared/utils';
import { SkeletonModule } from 'primeng/skeleton';
import { BehaviorSubject, catchError, combineLatest, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';

import { FormationCardComponent } from '../../dashboards/components/formation-card/formation-card.component';
import { FormationPeopleCardComponent } from '../../dashboards/components/formation-people-card/formation-people-card.component';
import { FormationMailingListCardComponent } from '../components/formation-mailing-list-card/formation-mailing-list-card.component';
import { FormationMeetingsCardComponent } from '../components/formation-meetings-card/formation-meetings-card.component';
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
  imports: [
    RouterLink,
    SkeletonModule,
    EmptyStateComponent,
    TagComponent,
    FormationStageStripComponent,
    FormationMeetingsCardComponent,
    FormationMailingListCardComponent,
    FormationCardComponent,
    FormationPeopleCardComponent,
  ],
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
    () => FORMATION_POST_FORMATION_SUBTITLES[this.currentStage()] ?? FORMATION_POST_FORMATION_SUBTITLES['Active']
  );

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
  protected readonly formationLead = computed(() => this.summary()?.formation_lead_name || FORMATION_PIPELINE_COPY.notSet);

  /** Re-fires the checklist read after the formation card saves (#5134), so the card re-renders the new stage. */
  private readonly checklistReload$ = new BehaviorSubject<void>(undefined);
  /**
   * The checklist response, read only to feed the two sidebar cards — its items are never rendered on this page. Tagged with the
   * slug it was fetched for; `activeChecklist` resolves only on a match, so a switch never pairs the previous child's card with the
   * new project. `null` while loading and when the read fails or 404s (Draft, #5541): the rail is then omitted, as before.
   */
  private readonly checklistState: Signal<{ slug: string; response: FormationChecklistResponse | null; failed: boolean } | null> = this.initChecklist();
  private readonly loadedChecklist = computed(() => {
    const loaded = this.checklistState();
    return loaded && loaded.slug === this.project()?.slug ? loaded : null;
  });
  protected readonly activeChecklist = computed(() => this.loadedChecklist()?.response ?? null);
  /** True only for a transient failure (not the 404 of a project with no checklist), where the rail offers a retry. */
  protected readonly checklistFailed = computed(() => this.loadedChecklist()?.failed === true);

  public constructor() {
    bindLfxDocumentTitle(computed(() => this.project()?.name));
  }

  protected onRecordSaved(): void {
    this.checklistReload$.next(undefined);
  }

  protected onRetrySummary(): void {
    this.summaryReload$.next(undefined);
  }

  protected onRetryChecklist(): void {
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

  private initChecklist(): Signal<{ slug: string; response: FormationChecklistResponse | null; failed: boolean } | null> {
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
            map((response) => ({ slug, response, failed: false })),
            catchError((err: unknown) => of({ slug, response: null, failed: isTransientFailure(err) }))
          );
        })
      ),
      { initialValue: null }
    );
  }
}

/** A gateway/network failure worth retrying; a 4xx (refused, hidden, no checklist) is an expected empty state, not an error. */
function isTransientFailure(err: unknown): boolean {
  const status = (err as { status?: unknown })?.status;
  return typeof status !== 'number' || status >= 500 || status === 0;
}
