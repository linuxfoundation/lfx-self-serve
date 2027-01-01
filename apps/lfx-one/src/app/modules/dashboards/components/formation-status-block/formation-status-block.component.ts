// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, linkedSignal, Signal, signal, viewChild } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { TagComponent } from '@components/tag/tag.component';
import { FORMATION_PIPELINE_COPY, FORMATION_PIPELINE_STAGE_SEVERITY } from '@lfx-one/shared/constants';
import type { FormationLeadSaved, FormationPipelineSummary } from '@lfx-one/shared/interfaces';
import { getFormationStageShortLabel, getPipelineLaunch, getPipelineStageKey } from '@lfx-one/shared/utils';
import { FormationService } from '@services/formation.service';
import { ProjectContextService } from '@services/project-context.service';
import { SkeletonModule } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';
import { BehaviorSubject, catchError, combineLatest, distinctUntilChanged, map, of, retry, switchMap, throwError } from 'rxjs';

import { FormationBriefCardComponent } from '../formation-brief-card/formation-brief-card.component';
import { FormationCardComponent } from '../formation-card/formation-card.component';
import { FormationCompaniesSectionComponent } from '../../../formations/components/formation-companies-section/formation-companies-section.component';
import { FormationStageStripComponent } from '../../../formations/components/formation-stage-strip/formation-stage-strip.component';

/**
 * The "Project in formation" block on the project Dashboard (#7083): stage, expected launch, Formation Lead and the stage strip,
 * shown to everyone who can open the project. Stage and launch come from the project context, so they need no extra read; the
 * Formation Lead comes from the pipeline summary read, which only the formation team and LF staff may make, so it is requested
 * for them alone and left out (never "Not set") for anyone else. The Formation status card (#7896) sits under the strip, and the companies
 * section under the block, both for the formation team only.
 */
@Component({
  selector: 'lfx-formation-status-block',
  imports: [
    TagComponent,
    FormationStageStripComponent,
    FormationBriefCardComponent,
    FormationCompaniesSectionComponent,
    FormationCardComponent,
    SkeletonModule,
    TooltipModule,
  ],
  templateUrl: './formation-status-block.component.html',
})
export class FormationStatusBlockComponent {
  private readonly projectContextService = inject(ProjectContextService);
  private readonly formationService = inject(FormationService);
  /** The embedded card owns the edit drawer and its writes; the heading's edit button only opens it. */
  private readonly formationCard = viewChild<FormationCardComponent>('formationCard');

  /** Formation-team membership: shows the companies section. */
  public readonly isFormationTeam = input<boolean>(false);
  /** Formation team or LF staff: may read the pipeline summary (Formation Lead). */
  public readonly canReadSummary = input<boolean>(false);
  /** Offers "Edit formation details" to the formation team: the project's writer flag plus team membership, resolved by the host. */
  public readonly canEdit = input<boolean>(false);

  /** Edit formation details stays with the formation team; the admin-tool link follows the card's own auditor check. */
  protected readonly canEditRecord = computed(() => this.isFormationTeam() && this.canEdit());
  protected readonly projectUid = computed(() => this.projectContextService.activeProject()?.uid ?? null);
  /**
   * False while a project switch is in flight: `activeProject` still holds the previous project for a moment, so nothing that
   * can write (or that reads by project) is mounted until it matches the selected context (#7120).
   */
  protected readonly isCurrentProject = computed(() => this.projectUid() !== null && this.projectUid() === this.projectContextService.activeContextUid());
  protected readonly projectSlug = computed(() => this.projectContextService.activeProject()?.slug ?? '');
  /** Bumped after the settings values are saved, so the status brief card reads the picked committee again. */
  protected readonly briefReloadKey = signal(0);
  protected readonly stage = computed(() => this.projectContextService.activeProject()?.stage ?? '');
  protected readonly stageLabel = computed(() => getFormationStageShortLabel(this.stage()));
  protected readonly stageSeverity = computed(() => {
    const key = getPipelineStageKey(this.stage());
    return key ? FORMATION_PIPELINE_STAGE_SEVERITY[key] : 'secondary';
  });

  /** Tagged with the uid it was read for, so a late answer never decorates another project. */
  private readonly summaryReload$ = new BehaviorSubject<void>(undefined);
  private readonly summaryState: Signal<{ uid: string; summary: FormationPipelineSummary | null; failed: boolean } | null> = toSignal(
    combineLatest([toObservable(computed(() => (this.canReadSummary() ? this.projectUid() : null))).pipe(distinctUntilChanged()), this.summaryReload$]).pipe(
      switchMap(([uid]) =>
        uid
          ? this.formationService.getFormationPipelineSummary(uid).pipe(
              // A gateway or network failure is retried once before it is shown; a 4xx (refused, hidden) is an expected empty state.
              retry({ count: 1, delay: (err) => (isTransientFailure(err) ? of(null) : throwError(() => err)) }),
              map((summary) => ({ uid, summary, failed: false })),
              catchError((err: unknown) => of({ uid, summary: null, failed: isTransientFailure(err) }))
            )
          : of(null)
      )
    ),
    { initialValue: null }
  );
  /**
   * The lead saved from this block. The summary reads the search index, which lags a write, so the saved value wins for its project.
   * Dropped on a project switch, so coming back shows what was read since, not what was saved before.
   */
  private readonly savedLead = linkedSignal<string | null, FormationLeadSaved | null>({ source: this.projectUid, computation: () => null });
  private readonly currentSavedLead = computed(() => {
    const saved = this.savedLead();
    return saved && saved.projectUid === this.projectUid() ? saved : null;
  });
  /** True only for a transient failure of the summary read, where the block offers a retry. */
  protected readonly summaryFailed = computed(() => {
    const state = this.summaryState();
    return !this.currentSavedLead() && state?.failed === true && state.uid === this.projectUid();
  });
  /** The Formation Lead slot is reserved while the summary loads, for viewers who can read it only; anyone else never gets the slot. */
  protected readonly leadLoading = computed(() => {
    if (!this.canReadSummary() || this.currentSavedLead()) return false;
    const uid = this.projectUid();
    if (!uid) return false;
    const state = this.summaryState();
    return state === null || state.uid !== uid;
  });
  private readonly summary = computed(() => {
    const state = this.summaryState();
    return state && state.uid === this.projectUid() ? state.summary : null;
  });

  /** The project's announcement date as the context reads it (settings), else the summary's; `undefined` while neither is known. */
  private readonly announcementDate = computed(() => this.projectContextService.activeProjectAnnouncementDate() ?? this.summary()?.announcement_date ?? null);
  /** Never claims "Not set" for a date that could not be read: a failed settings read shows nothing unless the summary supplied the date. */
  protected readonly showLaunch = computed(() => {
    if (this.projectContextService.activeProjectAnnouncementDateLoading()) return false;
    if (this.summary()) return true;
    return this.projectContextService.activeProjectAnnouncementDateReadable() && !this.projectContextService.activeProjectAnnouncementDateHasError();
  });
  protected readonly launch = computed(() => getPipelineLaunch(this.announcementDate(), new Date(), getPipelineStageKey(this.stage())));
  protected readonly formationLead = computed(() => {
    const saved = this.currentSavedLead();
    if (saved) return saved.lead?.name || saved.lead?.email || FORMATION_PIPELINE_COPY.notSet;
    const summary = this.summary();
    return summary ? summary.formation_lead_name || FORMATION_PIPELINE_COPY.notSet : null;
  });

  protected onEditDetails(): void {
    this.formationCard()?.onEdit();
  }

  protected onLeadSaved(saved: FormationLeadSaved): void {
    this.savedLead.set(saved);
  }

  protected onSourcesSaved(): void {
    this.briefReloadKey.update((key) => key + 1);
  }

  protected onRetrySummary(): void {
    this.summaryReload$.next(undefined);
  }
}

/** A gateway or network failure worth retrying; a 4xx (refused or hidden) is an expected empty state, not an error. */
function isTransientFailure(err: unknown): boolean {
  const status = (err as { status?: unknown })?.status;
  return typeof status !== 'number' || status >= 500 || status === 0;
}
