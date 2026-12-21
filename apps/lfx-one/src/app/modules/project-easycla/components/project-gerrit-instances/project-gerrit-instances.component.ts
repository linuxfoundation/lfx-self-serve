// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { PROJECT_GERRIT_INSTANCE_COPY, PROJECT_GERRIT_INSTANCES_LOADING_STATE as LOADING, PROJECT_GERRIT_REPOS_PAGE_SIZE } from '@lfx-one/shared/constants';
import type { ProjectGerritInstance, ProjectGerritInstancesState } from '@lfx-one/shared/interfaces';
import { ButtonComponent } from '@components/button/button.component';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { UserService } from '@services/user.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { catchError, combineLatest, map, Observable, of, startWith, switchMap, take } from 'rxjs';

@Component({
  selector: 'lfx-project-gerrit-instances',
  imports: [ButtonComponent, ConfirmDialogModule, TableComponent, TagComponent],
  providers: [ConfirmationService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-gerrit-instances.component.html',
})
export class ProjectGerritInstancesComponent {
  private readonly projectEasycla = inject(ProjectEasyclaService);
  private readonly userService = inject(UserService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly projectUid = input.required<string>();
  public readonly projectName = input.required<string>();
  public readonly claGroupId = input.required<string>();

  protected readonly copy = PROJECT_GERRIT_INSTANCE_COPY;
  protected readonly pageSize = PROJECT_GERRIT_REPOS_PAGE_SIZE;
  protected readonly unlinkingId = signal<string | null>(null);
  private readonly unlinkedIds = signal<ReadonlySet<string>>(new Set());
  private readonly reload = signal(0);
  private destroyed = false;

  protected readonly state: Signal<ProjectGerritInstancesState> = this.initState();
  protected readonly canCreate = computed((): boolean => this.readyAndNotImpersonating((state) => state.canCreate));
  protected readonly canRemove = computed((): boolean => this.readyAndNotImpersonating((state) => state.canRemove));
  protected readonly instances = computed((): ProjectGerritInstance[] => this.initInstances());
  protected readonly unlinkBusy = computed((): boolean => this.unlinkingId() !== null || this.projectEasycla.gerritWriteInFlight());

  public constructor() {
    this.destroyRef.onDestroy(() => (this.destroyed = true));
  }

  protected retry(): void {
    if (this.destroyed) return;
    this.reload.update((count) => count + 1);
  }

  protected unlink(instance: ProjectGerritInstance): void {
    if (!this.canRemove() || !instance.ownedByProject || this.unlinkBusy()) return;
    this.confirmationService.confirm({
      header: this.copy.unlinkTitle,
      message: `${this.copy.unlinkPrompt} ${instance.name} ${this.copy.unlinkFrom} ${this.projectName()}? ${this.copy.unlinkConsequence}`,
      acceptLabel: this.copy.unlink,
      rejectLabel: this.copy.cancel,
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => this.runUnlink(instance.gerritId),
    });
  }

  private runUnlink(gerritId: string): void {
    this.unlinkingId.set(gerritId);
    this.projectEasycla
      .unlinkGerritInstance(this.projectUid(), this.claGroupId(), gerritId)
      // A confirmed unlink reports its result even if the user leaves the Gerrit tab.
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.unlinkedIds.update((ids) => new Set([...ids, gerritId]));
          this.unlinkingId.set(null);
          this.messageService.add({ severity: 'success', summary: this.copy.unlinkTitle, detail: this.copy.unlinked });
          this.retry();
        },
        error: () => {
          this.unlinkingId.set(null);
          this.messageService.add({ severity: 'error', summary: this.copy.unlinkTitle, detail: this.copy.unlinkFailed });
          this.retry();
        },
      });
  }

  private initInstances(): ProjectGerritInstance[] {
    const state = this.state();
    if (state.kind !== 'ready') return [];
    const unlinked = this.unlinkedIds();
    return state.instances.filter((instance) => !unlinked.has(instance.gerritId));
  }

  private readyAndNotImpersonating(pick: (state: Extract<ProjectGerritInstancesState, { kind: 'ready' }>) => boolean): boolean {
    const state = this.state();
    return state.kind === 'ready' && pick(state) && !this.userService.impersonating();
  }

  private initState(): Signal<ProjectGerritInstancesState> {
    // A remounted tab also reloads when an unlink started by an earlier instance of it settles.
    const reload$ = toObservable(computed(() => [this.reload(), this.projectEasycla.gerritWriteRevision()]));
    return toSignal(
      combineLatest([toObservable(this.projectUid), toObservable(this.claGroupId)]).pipe(
        switchMap(([projectUid, claGroupId]) => reload$.pipe(map((_, index) => ({ projectUid, claGroupId, refresh: index > 0 })))),
        switchMap(({ projectUid, claGroupId, refresh }) => this.load(projectUid, claGroupId, refresh && this.state().kind === 'ready'))
      ),
      { initialValue: LOADING }
    );
  }

  private load(projectUid: string, claGroupId: string, keepCurrentRows: boolean): Observable<ProjectGerritInstancesState> {
    const state$ = this.projectEasycla.getAccess(projectUid).pipe(
      switchMap(
        (access): Observable<ProjectGerritInstancesState> =>
          access.permissions.gerritsView !== true
            ? of({ kind: 'no-access' })
            : this.projectEasycla.listGerritInstances(projectUid, claGroupId).pipe(
                map(
                  (list): ProjectGerritInstancesState => ({
                    kind: 'ready',
                    instances: list.instances,
                    canCreate: access.permissions.gerritsCreate === true,
                    canRemove: access.permissions.gerritRemove === true,
                  })
                )
              )
      ),
      catchError((error: unknown) => {
        const httpError = error instanceof HttpErrorResponse ? error : null;
        if (httpError?.status === 403) return of<ProjectGerritInstancesState>({ kind: 'no-access' });
        console.error('Failed to load Gerrit instances:', httpError?.status ?? 'unknown', httpError?.message ?? String(error));
        return of<ProjectGerritInstancesState>({ kind: 'unavailable' });
      })
    );
    return keepCurrentRows ? state$ : state$.pipe(startWith(LOADING));
  }
}
