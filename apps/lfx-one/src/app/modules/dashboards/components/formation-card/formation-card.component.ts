// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentType } from '@angular/cdk/portal';
import { Component, computed, DestroyRef, inject, input, output, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { TagComponent } from '@components/tag/tag.component';
import { environment } from '@environments/environment';
import {
  FORMATION_DEFINITION_SUCCESS_MESSAGE,
  FORMATION_RECORD_ERROR_MESSAGES,
  FORMATION_RECORD_SUCCESS_MESSAGE,
  FORMATION_SOURCES_SUCCESS_MESSAGE,
} from '@lfx-one/shared/constants';
import type {
  FormationCardRecord,
  FormationCardView,
  FormationDefinitionEditDrawerData,
  FormationDefinitionFields,
  FormationRecordEditDrawerData,
  UpdateFormationRecordRequest,
  UpdateFormationSourcesRequest,
} from '@lfx-one/shared/interfaces';
import { formatAnnouncementDateLabel, getFormationSubStageLabel } from '@lfx-one/shared/utils';
import { FormationService } from '@services/formation.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectService } from '@services/project.service';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { MessageService } from 'primeng/api';
import { SkeletonModule } from 'primeng/skeleton';
import { filter, map, Observable, ReplaySubject, switchMap, take } from 'rxjs';

import { FormationDefinitionEditDrawerComponent } from '../formation-definition-edit-drawer/formation-definition-edit-drawer.component';
import { FormationRecordEditDrawerComponent } from '../formation-record-edit-drawer/formation-record-edit-drawer.component';

/**
 * The Formation sidebar card (GH-1955) — sub-stage pill, announcement date, slug, and — for
 * project `auditor`s (and writers) only — a deep link into the admin tool. Each host decides when
 * to render it: the project dashboard sidebar gates on
 * `ProjectContextService.isActiveProjectInFormation`, while the foundation formation page passes a
 * `formation` record built from the project it shows — the context service describes the *parent
 * foundation* there, so it cannot be that page's gate.
 *
 * Epic 1 scope (revised #1955, 2 Sep 2026): the card renders only fields the synced record already
 * carries. Formation lead/coordinator/partner contacts and the intake block (repository, assigning
 * org, trademark status, logo) came from the Epic 2 application form — with no intake in Epic 1
 * there's no source for those fields, so they're not on this card. `ProjectStaffCardComponent`
 * directly above this card in the sidebar already covers `executive_director`/`program_manager`/
 * `opportunity_owner`.
 *
 * **Admin-link gating**: the guard checks `auditor` OR `writer` on the *project* FGA type (see
 * `initIsAuditor` below) — GH-1954 grants LF Staff `auditor` (not `writer`) on non-public
 * projects, so a `writer`-only guard would hide this deep link from most of staff. Note this
 * check resolves wider than "staff": project `writer`s (maintainers, EDs) and `auditor`s
 * inherited from the parent foundation (`project#auditor` cascades from `parent`) also pass it —
 * the chip below is worded accordingly rather than as a literal staff-only claim.
 *
 * The ticket also asked for two distinct admin-tool links ("Edit stage" and "Set up"). Neither a
 * `?tab=` param nor a `/setup` sub-route exists on `environment.urls.pcc` (verified — see
 * `initAdminToolUrl`), so this ships a single link to the bare project page, the only destination
 * actually confirmed to resolve. Both the specific "Edit stage" destination and any dedicated
 * "Set up" sub-page need a product/PCC decision before a more specific link can be built.
 *
 * **Two data sources, one view-model** (`view` below). With the `formation` input set the card
 * renders entirely from that record and never reads `ProjectContextService` — that's load-bearing
 * on the foundation drill-down (`/foundation/formations/:projectSlug`), where the context service
 * points at the *foundation*, so any partial fallback would render the parent's slug beside the
 * child's stage (#2719).
 * With the input left `null` (the project dashboard sidebar) it keeps the original behavior:
 * project fields and uid off `ProjectContextService.activeProject`, and the announcement date off
 * its shared `activeProjectAnnouncementDate`/`Loading`/`HasError`/`Readable` signals (GH-1955).
 * `Readable` is false for a caller who is neither writer nor auditor — the date block is omitted
 * rather than rendered as "Not set" or as a load error (GH-2794).
 *
 * The `auditor` gate reads `initIsAuditorState`'s `getProject(uid, false, { auditor: true })` lookup.
 * For the active project, that replays the shared `PROJECT_ACCESS_LOOKUP` entry (#6980); a different
 * uid, such as a drill-down child, gets its own fetch.
 *
 * `isAuditor`/`sfid` are derived from uid-tagged resolved state (`isAuditorState`/`sfidState`),
 * not read directly off the raw `toSignal` result: during a project switch, `activeProject` (and
 * therefore `projectUid`) can advance to the new project before this card's own in-flight
 * `getProject`/`getProjectSfid` calls for the *previous* uid resolve. Gating on `state.uid ===
 * projectUid()` suppresses that stale window instead of briefly showing the previous project's
 * admin-tool link/SFID — mirrors the uid-tagging pattern in `committee-view.component.ts`'s
 * `meetingCoordinatorState`.
 */
@Component({
  selector: 'lfx-formation-card',
  imports: [ButtonComponent, TagComponent, SkeletonModule],
  templateUrl: './formation-card.component.html',
})
export class FormationCardComponent {
  private readonly projectContextService = inject(ProjectContextService);
  private readonly projectService = inject(ProjectService);
  private readonly formationService = inject(FormationService);
  private readonly drawerService = inject(UiDrawerService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  /** Set on teardown so a write that outlives the card never emits on its destroyed output. */
  private destroyed = false;

  /**
   * Renders the card from a record the host built instead of the project context — the foundation
   * drill-down (`/foundation/formations/:projectSlug`) passes the project it already loaded, so
   * everything the card *renders* — slug, sub-stage, announcement date — costs no extra request
   * (#2719). An absent `announcement_date` means the host could not read it, and the date row is
   * omitted rather than shown as "Not set". The admin-tool deep link is the exception:
   * its `auditor` probe and SFID lookup stay separate calls and fail closed (see
   * `initIsAuditorState`/`initSfidState`), so a reader who can't make them simply sees the card
   * without the link. `null` (the default) preserves the original behavior: everything resolves
   * from `ProjectContextService`, as on the project dashboard sidebar.
   */
  public readonly formation = input<FormationCardRecord | null>(null);

  /**
   * Whether to offer the stage / legal-entity edit panel (#5134) — the project's `writer` flag
   * and formation-team membership, both resolved by the host. Only the foundation formation page
   * passes it; the project dashboard sidebar leaves it `false`, so that surface keeps the read-only card.
   */
  public readonly canEditRecord = input<boolean>(false);
  /**
   * Renders only the actions (edit button and admin-tool link) with no heading, stage, date, slug or read-only copy, and nothing at all
   * when the viewer has neither. The project Dashboard's formation status block embeds the card this way, so the edit action (formation
   * team) and the admin-tool link (the card's own auditor check) survive without a second Formation card (#7083).
   */
  public readonly actionsOnly = input<boolean>(false);
  /** Emitted after a successful save so the host re-reads the project and the card re-renders the new stage. */
  public readonly recordSaved = output<void>();

  protected readonly view: Signal<FormationCardView | null> = this.initView();
  /**
   * Announcement-date tri-state. Only meaningful in context mode — in input mode the date arrived
   * with the record, so there is nothing left to load or fail.
   */
  protected readonly loading = computed(() => !this.formation() && this.projectContextService.activeProjectAnnouncementDateLoading());
  protected readonly hasError = computed(() => !this.formation() && this.projectContextService.activeProjectAnnouncementDateHasError());
  /** Input mode shows the date when the host supplied one (possibly "Not set"). Context mode only when the caller may read settings. */
  protected readonly showAnnouncementDate = computed(() => {
    const formation = this.formation();
    return formation ? formation.announcement_date !== undefined : this.projectContextService.activeProjectAnnouncementDateReadable();
  });
  private readonly projectUid = computed(() => this.view()?.uid ?? null);

  private readonly isAuditorState: Signal<{ uid: string; isAuditor: boolean } | null> = this.initIsAuditorState();
  protected readonly isAuditor: Signal<boolean> = computed(() => {
    const state = this.isAuditorState();
    return state !== null && state.uid === this.projectUid() ? state.isAuditor : false;
  });

  private readonly sfidState: Signal<{ uid: string; sfid: string | null } | null> = this.initSfidState();
  protected readonly sfid: Signal<string | null> = computed(() => {
    const state = this.sfidState();
    return state !== null && state.uid === this.projectUid() ? state.sfid : null;
  });

  protected readonly adminToolUrl: Signal<string> = this.initAdminToolUrl();
  /** In `actionsOnly` mode the card renders nothing unless the viewer has an action to take: edit, or the admin-tool link. */
  protected readonly hasActions = computed(() => (this.canEditRecord() && !!this.view()?.uid) || (this.isAuditor() && !!this.sfid()));

  public constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });
  }

  /**
   * Opens the stage / legal-entity edit drawer through `UiDrawerService` (focus entry and return, dialog name
   * and Escape come with it). The card — not the drawer — owns the write ({@link saveRecord}), so a drawer
   * dismissed or destroyed mid-PUT cannot cancel it: the request, cache eviction, toasts and refreshes all run.
   */
  protected onEdit(): void {
    const projectUid = this.view()?.uid;
    if (!projectUid) return;

    this.openEditDrawer(
      FormationRecordEditDrawerComponent,
      (isDismissing): FormationRecordEditDrawerData => ({
        projectUid,
        save: (changes: UpdateFormationRecordRequest) => this.saveRecord(projectUid, changes, isDismissing),
        saveSources: (changes: UpdateFormationSourcesRequest) => this.saveSources(projectUid, changes, isDismissing),
      })
    );
  }

  /** Opens the licensing and governance drawer. As with {@link onEdit}, the card owns the write. */
  protected onEditDefinition(): void {
    const projectUid = this.view()?.uid;
    if (!projectUid) return;

    this.openEditDrawer(
      FormationDefinitionEditDrawerComponent,
      (isDismissing): FormationDefinitionEditDrawerData => ({
        projectUid,
        save: (fields: FormationDefinitionFields, etag: string) =>
          this.runDetached(this.projectService.updateFormationDefinition(projectUid, fields, etag), isDismissing, () => {
            this.messageService.add({ severity: 'success', summary: 'Saved', detail: FORMATION_DEFINITION_SUCCESS_MESSAGE });
          }),
      })
    );
  }

  private openEditDrawer<D, C>(component: ComponentType<C>, buildData: (isDismissing: () => boolean) => D): void {
    // Per open: set as soon as a dismissal is requested (Escape, backdrop, header close ask `canClose` before the exit
    // animation starts) and again once `closed` fires, so a failure in either window is surfaced as a toast.
    let dismissing = false;
    this.drawerService
      .open<boolean, D, C>(component, {
        data: buildData(() => dismissing),
        width: 520,
        // Never blocks: the write is the card's, so closing mid-PUT is safe. It only records that the drawer is on its way out.
        canClose: () => {
          dismissing = true;
          return true;
        },
      })
      // `take(1)` bounds the subscription; it is deliberately not tied to the card's lifetime, so a closure that lands after
      // the card is torn down is still recorded for a write that outlives both.
      .closed.pipe(take(1))
      .subscribe(() => {
        dismissing = true;
      });
  }

  /**
   * Runs the PUT detached from the drawer (no `takeUntilDestroyed`: a sent write must complete) and replays the
   * outcome to the drawer, which only listens. After a save the active project's stage is re-read (a no-op on the
   * foundation drill-down, where the context is the foundation and not the edited child) and the host is told to
   * re-read the project — but only while this card still shows the project that was saved. A failure is shown inline
   * only while the drawer is open, not being dismissed (`canClose` was never asked) and its outcome subscriber is still
   * attached; otherwise the drawer is gone or going, so it is surfaced as a toast instead of an inline message nobody can see.
   */
  private saveRecord(projectUid: string, changes: UpdateFormationRecordRequest, isDismissing: () => boolean): Observable<void> {
    return this.runDetached(this.projectService.updateFormationRecord(projectUid, changes), isDismissing, () => {
      this.messageService.add({ severity: 'success', summary: 'Saved', detail: FORMATION_RECORD_SUCCESS_MESSAGE });
      this.projectContextService.refreshActiveProject(projectUid);
      if (!this.destroyed && this.projectUid() === projectUid) {
        this.recordSaved.emit();
      }
    });
  }

  /**
   * The formation committee and mailing list markers (#7190) live in the project's settings, a different upstream resource from the record,
   * so this is its own write. It is sent together with {@link saveRecord} when both changed, and has the same detached outcome handling.
   */
  private saveSources(projectUid: string, changes: UpdateFormationSourcesRequest, isDismissing: () => boolean): Observable<void> {
    return this.runDetached(this.formationService.updateFormationSources(projectUid, changes), isDismissing, () => {
      this.messageService.add({ severity: 'success', summary: 'Saved', detail: FORMATION_SOURCES_SUCCESS_MESSAGE });
    });
  }

  /** Runs one write detached from the drawer and replays its outcome (a next/complete, or the HTTP error) to whoever is still listening. */
  private runDetached(request$: Observable<unknown>, isDismissing: () => boolean, onSuccess: () => void): Observable<void> {
    const outcome = new ReplaySubject<void>(1);
    request$.subscribe({
      next: () => {
        onSuccess();
        outcome.next();
        outcome.complete();
      },
      error: (error: unknown) => {
        if (!outcome.observed || isDismissing()) {
          // Toast only: a closing drawer must not also flash the inline error, so its stream completes without it.
          this.messageService.add({ severity: 'error', summary: 'Not saved', detail: FORMATION_RECORD_ERROR_MESSAGES.generic });
          outcome.complete();
          return;
        }
        outcome.error(error);
      },
    });
    return outcome.asObservable();
  }

  /**
   * Input mode wins outright — no per-field fallback to `ProjectContextService`. See the class
   * doc: on the drill-down that service describes the parent foundation, so a mixed view-model
   * would pair the foundation's slug with the child's stage.
   */
  private initView(): Signal<FormationCardView | null> {
    return computed(() => {
      const formation = this.formation();
      if (formation) {
        return {
          uid: formation.parent_project_uid ?? null,
          slug: formation.parent_project_slug,
          subStageLabel: getFormationSubStageLabel(formation.sub_stage_raw),
          announcementLabel: formatAnnouncementDateLabel(formation.announcement_date),
        };
      }

      const project = this.projectContextService.activeProject();
      if (!project) {
        return null;
      }
      return {
        uid: project.uid ?? null,
        slug: project.slug,
        subStageLabel: this.projectContextService.activeProjectFormationSubStage(),
        announcementLabel: formatAnnouncementDateLabel(this.projectContextService.activeProjectAnnouncementDate()),
      };
    });
  }

  // `auditor` FGA check (GH-1955). For the active project this replays the shared
  // `PROJECT_ACCESS_LOOKUP` entry `ProjectContextService.activeProject` already fetched (its uid alias
  // covers this `{ auditor: true }` lookup, #6980), so it only makes its own request for a different
  // uid, such as a drill-down child project. `writer === true` is load-bearing, not redundant: the server
  // skips the auditor check entirely once a caller is already a writer (a strict superset of
  // access), so a writer's `auditor` field comes back `undefined` — without the OR, a project
  // writer would be wrongly denied this deep link.
  // No catchError here — ProjectService.getProject already resolves any HTTP failure to `null`
  // internally (logging as it does so), so `project?.writer`/`project?.auditor` on a failed fetch
  // are both `undefined`, and the map below already yields `false` for that case.
  private initIsAuditorState(): Signal<{ uid: string; isAuditor: boolean } | null> {
    return toSignal(
      toObservable(this.projectUid).pipe(
        filter((uid): uid is string => !!uid),
        switchMap((uid) =>
          this.projectService
            .getProject(uid, false, { auditor: true })
            .pipe(map((project) => ({ uid, isAuditor: project?.writer === true || project?.auditor === true })))
        )
      ),
      { initialValue: null }
    );
  }

  // Only fetched once `isAuditor()` resolves true — everyone else can never see the admin-tool link
  // this resolves for, so a non-auditor viewer shouldn't pay for the round trip.
  // `ProjectService.getProjectSfid` already logs and resolves to `null` on failure — no additional
  // catchError needed here.
  private initSfidState(): Signal<{ uid: string; sfid: string | null } | null> {
    return toSignal(
      toObservable(computed(() => (this.isAuditor() ? this.projectUid() : null))).pipe(
        filter((uid): uid is string => !!uid),
        switchMap((uid) => this.projectService.getProjectSfid(uid).pipe(map((sfid) => ({ uid, sfid }))))
      ),
      { initialValue: null }
    );
  }

  /**
   * `environment.urls.pcc` resolves to PCC's v2 frontend (`pcc.dev.platform.linuxfoundation.org` /
   * `projectadmin.lfx.linuxfoundation.org` in prod — confirmed via `lfx-pcc`'s
   * `apps/v2-frontend/serverless.yml` host mappings), whose routing (`pages-routing.module.ts`)
   * declares `project/:id`, `project/:id/operations`, `project/:id/collaboration`,
   * `project/:id/onboarding`, `project/:id/development`, `project/:id/reports`, and no `**`
   * fallback. None of those is an obvious "stage" or "setup" destination, and this card's first
   * two attempts at guessing one (`?tab=` params, then a v1-only `/setup` route neither of which
   * exists on v2) were both wrong. `/project/:id` is the one route confirmed to resolve — use that
   * until product/PCC names the real destination.
   *
   * v2 also declares a `project-formation` route (`projectFormationGuard`), deliberately not used
   * here: it takes no `:id` param, so it can't serve a per-project deep link — it looks like the
   * global Formations queue (#1956), not a per-project stage editor.
   */
  private initAdminToolUrl(): Signal<string> {
    return computed(() => {
      const sfid = this.sfid();
      return sfid ? `${this.pccBaseUrl()}/project/${encodeURIComponent(sfid)}` : '';
    });
  }

  private pccBaseUrl(): string {
    const base = environment.urls.pcc;
    return base.endsWith('/') ? base.slice(0, -1) : base;
  }
}
