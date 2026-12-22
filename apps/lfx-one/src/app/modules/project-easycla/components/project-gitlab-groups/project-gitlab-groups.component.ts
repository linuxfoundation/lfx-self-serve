// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import {
  PROJECT_CLA_ERROR_CODES,
  PROJECT_GITLAB_GROUP_COPY,
  PROJECT_GITLAB_GROUPS_LOADING_STATE as LOADING,
  PROJECT_GITLAB_REPOS_PAGE_SIZE,
} from '@lfx-one/shared/constants';
import type {
  ProjectGithubOrganizationConfig,
  ProjectGitlabGroup,
  ProjectGitlabGroupRow,
  ProjectGitlabGroupsState,
  ProjectGitlabRepositoryRow,
} from '@lfx-one/shared/interfaces';
import {
  githubOrgDisassociateBlock,
  githubRepoLockReason,
  githubRepoRowState,
  gitlabGroupPathFromUrl,
  gitlabGroupRowState,
  isSameClaGroup,
  isSameGitlabGroupPath,
} from '@lfx-one/shared/utils';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import { ToggleComponent } from '@components/toggle/toggle.component';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { UserService } from '@services/user.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { catchError, filter, map, Observable, of, ReplaySubject, startWith, switchMap, take, tap } from 'rxjs';

import { gitlabGroupAddErrorCopy } from '../../project-easycla.utils';
import {
  ProjectGithubOrgSettingsDialogComponent,
  projectGithubOrgSettingsDialogConfig,
} from '../project-github-org-settings-dialog/project-github-org-settings-dialog.component';
import {
  ProjectGitlabInstallDialogComponent,
  projectGitlabInstallDialogConfig,
} from '../project-gitlab-install-dialog/project-gitlab-install-dialog.component';

@Component({
  selector: 'lfx-project-gitlab-groups',
  imports: [ButtonComponent, ConfirmDialogModule, InputTextComponent, TableComponent, TagComponent, ToggleComponent],
  providers: [ConfirmationService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-gitlab-groups.component.html',
})
export class ProjectGitlabGroupsComponent {
  private readonly projectEasycla = inject(ProjectEasyclaService);
  private readonly userService = inject(UserService);
  private readonly dialogService = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);

  public readonly projectUid = input.required<string>();
  public readonly projectName = input.required<string>();
  public readonly claGroupId = input<string>('');

  protected readonly addForm = new FormGroup({ groupUrl: new FormControl('', { nonNullable: true }) });

  protected readonly copy = PROJECT_GITLAB_GROUP_COPY;
  protected readonly pageSize = PROJECT_GITLAB_REPOS_PAGE_SIZE;
  protected readonly addError = signal('');
  protected readonly adding = signal(false);
  protected readonly connectingPath = signal<string | null>(null);
  private readonly reload = signal(0);
  // The dialog is attached to the document body, so it outlives this tab unless closed here.
  private installDialog: DynamicDialogRef | null = null;
  private settingsDialog: DynamicDialogRef | null = null;
  // Confirmed writes outlive the tab so a tab switch cannot abort them; only the reload is skipped once it is gone.
  private destroyed = false;
  private readonly listWriteRevision = signal(0);

  protected readonly state: Signal<ProjectGitlabGroupsState> = this.initState();
  protected readonly rows = computed((): ProjectGitlabGroupRow[] => this.initRows());
  protected readonly canAdd = computed((): boolean => this.initCanAdd());
  protected readonly canEnforce = computed((): boolean => this.initCanEnforce());
  protected readonly canConfigure = computed((): boolean => this.readyAndNotImpersonating((state) => state.canConfigure && this.claGroupId() !== ''));
  protected readonly canDisassociate = computed((): boolean => this.readyAndNotImpersonating((state) => state.canDisassociate));
  private readonly writing = signal(false);
  // Rows from before the post-write reload still show the pre-write enforcement, so nothing may act on them until a list requested after it arrives.
  protected readonly locked = computed(
    (): boolean =>
      this.writing() ||
      this.projectEasycla.gitlabWriteInFlight(this.projectUid()) ||
      this.projectEasycla.gitlabWriteRevision(this.projectUid()) !== this.listWriteRevision()
  );
  private readonly switchRevision = signal(0);
  protected readonly switchVersion = this.switchRevision.asReadonly();

  public constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.installDialog?.close();
      this.settingsDialog?.close();
    });
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.connect();
  }

  protected connect(): void {
    if (!this.canAdd() || this.adding()) return;
    const groupUrl = this.addForm.controls.groupUrl.value.trim();
    const fullPath = gitlabGroupPathFromUrl(groupUrl);
    const error = this.validate(fullPath);
    this.addError.set(error);
    this.connectingPath.set(null);
    if (error || !fullPath) return;

    this.adding.set(true);
    this.projectEasycla
      .addGitlabGroup(this.projectUid(), groupUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (group) => this.connected(group),
        error: (failure: unknown) => {
          const status = failure instanceof HttpErrorResponse ? failure.status : 0;
          if (status >= 500) {
            this.findAfterFailure(fullPath, status === 504);
            return;
          }
          this.adding.set(false);
          this.addError.set(gitlabGroupAddErrorCopy(failure));
        },
      });
  }

  protected openInstall(group: Pick<ProjectGitlabGroup, 'fullPath' | 'installUrl'>): void {
    this.installDialog?.close();
    const ref = this.dialogService.open(
      ProjectGitlabInstallDialogComponent,
      projectGitlabInstallDialogConfig({ fullPath: group.fullPath, projectName: this.projectName(), installUrl: group.installUrl })
    ) as DynamicDialogRef | null;
    this.installDialog = ref;
    ref?.onDestroy.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.installDialog === ref) this.installDialog = null;
      this.retry();
    });
  }

  protected onToggleRepository(row: ProjectGitlabRepositoryRow, checked: boolean): void {
    if (!this.canEnforce() || this.locked() || row.rowState === 'locked' || !row.gitlabId || (row.rowState === 'unreachable' && checked)) {
      this.resetSwitches();
      return;
    }
    this.confirmationService.confirm({
      header: checked ? this.copy.enforceTitle : this.copy.unenforceTitle,
      message: `${checked ? this.copy.enforcePrompt : this.copy.unenforcePrompt} ${row.name}?`,
      acceptLabel: checked ? this.copy.enforceTitle : this.copy.unenforceTitle,
      rejectLabel: this.copy.cancel,
      acceptButtonStyleClass: 'p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => this.setEnforced(row, checked),
      reject: () => this.resetSwitches(),
    });
  }

  protected openSettings(row: ProjectGitlabGroupRow): void {
    if (!this.canConfigure() || this.locked()) return;
    this.settingsDialog?.close();
    const ref = this.dialogService.open(
      ProjectGithubOrgSettingsDialogComponent,
      projectGithubOrgSettingsDialogConfig({
        organizationName: row.fullPath,
        host: 'gitlab.com',
        header: this.copy.settingsTitle,
        saveFailed: this.copy.settingsSaveFailed,
        config: { autoEnabled: row.autoEnabled, branchProtectionEnabled: row.branchProtectionEnabled },
        save: (config: ProjectGithubOrganizationConfig) => this.saveSettings(row.groupId, config),
      })
    ) as DynamicDialogRef | null;
    this.settingsDialog = ref;
    ref?.onClose
      .pipe(
        take(1),
        tap(() => {
          if (this.settingsDialog === ref) this.settingsDialog = null;
        }),
        filter((saved: unknown) => saved === true),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        this.messageService.add({ severity: 'success', summary: this.copy.additionalSettings, detail: this.copy.settingsSaved });
        this.retry();
      });
  }

  protected disassociate(row: ProjectGitlabGroupRow): void {
    if (!this.canDisassociate() || this.locked()) return;
    const block = githubOrgDisassociateBlock(row.repositories, this.copy.disassociateBlocked);
    if (block) {
      this.confirmationService.confirm({
        header: this.copy.disassociateTitle,
        message: block,
        acceptLabel: this.copy.disassociateOk,
        acceptButtonStyleClass: 'p-button-sm',
        rejectVisible: false,
      });
      return;
    }
    this.confirmationService.confirm({
      header: this.copy.disassociateTitle,
      message: `${this.copy.disassociatePrompt} gitlab.com/${row.fullPath} ${this.copy.disassociateFrom} ${this.projectName()}? ${this.copy.disassociateConsequence}`,
      acceptLabel: this.copy.disassociateTitle,
      rejectLabel: this.copy.cancel,
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => this.runDisassociate(row.fullPath),
    });
  }

  protected retry(): void {
    if (this.destroyed) return;
    this.reload.update((count) => count + 1);
  }

  protected checkAgain(): void {
    const fullPath = this.connectingPath();
    if (!fullPath || this.adding()) return;
    this.adding.set(true);
    this.findAfterFailure(fullPath, true);
  }

  private connected(group: ProjectGitlabGroup): void {
    this.adding.set(false);
    this.connectingPath.set(null);
    this.addError.set('');
    this.addForm.reset();
    this.openInstall(group);
  }

  private findAfterFailure(fullPath: string, timedOut: boolean): void {
    this.projectEasycla
      .listGitlabGroups(this.projectUid())
      .pipe(
        map((list) => ({ listed: true, group: list.groups.find((group) => group.ownedByProject && isSameGitlabGroupPath(group.fullPath, fullPath)) ?? null })),
        catchError(() => of({ listed: false, group: null })),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ listed, group }) => {
        if (group) {
          this.connected(group);
          return;
        }
        this.adding.set(false);
        this.connectingPath.set(timedOut ? fullPath : null);
        this.addError.set(timedOut ? this.copy.stillConnecting : this.copy.addFailed);
        if (listed) this.retry();
      });
  }

  private initState(): Signal<ProjectGitlabGroupsState> {
    const writeRevision = computed(() => this.projectEasycla.gitlabWriteRevision(this.projectUid()));
    const reload$ = toObservable(computed((): [number, number] => [this.reload(), writeRevision()]));
    return toSignal(
      toObservable(this.projectUid).pipe(
        switchMap((projectUid) => reload$.pipe(map(([, writeRevision], index) => ({ projectUid, refresh: index > 0, writeRevision })))),
        switchMap(({ projectUid, refresh, writeRevision }) =>
          this.load(projectUid, refresh && this.state().kind === 'ready').pipe(
            tap((state) => {
              if (state.kind !== 'loading') this.listWriteRevision.set(writeRevision);
            })
          )
        )
      ),
      { initialValue: LOADING }
    );
  }

  private initRows(): ProjectGitlabGroupRow[] {
    const state = this.state();
    if (state.kind !== 'ready') return [];
    return state.groups.map((group) => {
      const rowState = gitlabGroupRowState(group);
      // EasyCLA still lists an unreadable group's stored repositories; they stay visible so they can be unenforced, but not enforced.
      const groupReachable = rowState !== 'unreadable';
      return {
        ...group,
        rowState,
        repositoryLabel: `${group.repositoryCount} ${group.repositoryCount === 1 ? this.copy.project : this.copy.projects}`,
        repositoryRows: group.repositories.map((stored) => {
          const repository = { ...stored, reachable: stored.reachable && groupReachable };
          return {
            ...repository,
            rowState: githubRepoRowState(repository, this.claGroupId()),
            lockReason: githubRepoLockReason(repository, this.claGroupId()),
            switchLabel: `${this.copy.enforceFor} ${repository.name}`,
          };
        }),
        installLabel: `${this.copy.install} ${this.copy.installFor} gitlab.com/${group.fullPath}`,
        autoEnableLabel: this.autoEnableLabel(group),
        branchProtectionLabel: `${this.copy.branchProtectionChip}: ${group.branchProtectionEnabled ? this.copy.on : this.copy.off}`,
      };
    });
  }

  private setEnforced(row: ProjectGitlabRepositoryRow, enforced: boolean): void {
    this.writing.set(true);
    this.projectEasycla
      .setGitlabRepositoriesEnforced(this.projectUid(), this.claGroupId(), { gitlabIds: [row.gitlabId], enforced })
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.writing.set(false);
          this.messageService.add({ severity: 'success', summary: this.copy.enforceTitle, detail: enforced ? this.copy.enforced : this.copy.unenforced });
          this.retry();
        },
        error: () => {
          this.writing.set(false);
          this.resetSwitches();
          this.messageService.add({
            severity: 'error',
            summary: this.copy.enforceTitle,
            detail: enforced ? this.copy.enforceFailed : this.copy.unenforceFailed,
          });
          this.retry();
        },
      });
  }

  private runDisassociate(fullPath: string): void {
    this.writing.set(true);
    this.projectEasycla
      .disassociateGitlabGroup(this.projectUid(), fullPath)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.writing.set(false);
          this.messageService.add({ severity: 'success', summary: this.copy.disassociateTitle, detail: this.copy.disassociated });
          this.retry();
        },
        error: (failure: unknown) => {
          this.writing.set(false);
          const blocked = failure instanceof HttpErrorResponse && failure.error?.code === PROJECT_CLA_ERROR_CODES.orgHasEnforcedRepositories;
          this.messageService.add({
            severity: 'error',
            summary: this.copy.disassociateTitle,
            detail: blocked ? this.copy.disassociateBlocked : this.copy.disassociateFailed,
          });
          this.retry();
        },
      });
  }

  // The settings dialog closes with this tab, so the save runs on its own subscription and reports here if the tab has gone.
  private saveSettings(groupId: number, config: ProjectGithubOrganizationConfig): Observable<void> {
    const result = new ReplaySubject<void>(1);
    this.projectEasycla
      .updateGitlabGroupConfig(this.projectUid(), this.claGroupId(), groupId, config)
      .pipe(take(1))
      .subscribe({
        next: () => {
          if (this.destroyed) this.messageService.add({ severity: 'success', summary: this.copy.additionalSettings, detail: this.copy.settingsSaved });
          result.next();
          result.complete();
        },
        error: (failure: unknown) => {
          if (this.destroyed) this.messageService.add({ severity: 'error', summary: this.copy.additionalSettings, detail: this.copy.settingsSaveFailed });
          result.error(failure);
        },
      });
    return result.asObservable();
  }

  private readyAndNotImpersonating(check: (state: Extract<ProjectGitlabGroupsState, { kind: 'ready' }>) => boolean): boolean {
    const state = this.state();
    return state.kind === 'ready' && check(state) && !this.userService.impersonating();
  }

  private autoEnableLabel(group: ProjectGitlabGroup): string {
    if (!group.autoEnabled) return `${this.copy.autoEnableChip}: ${this.copy.off}`;
    const otherGroup = group.autoEnabledClaGroupId !== '' && !isSameClaGroup(group.autoEnabledClaGroupId, this.claGroupId());
    return otherGroup && group.autoEnabledClaGroupName
      ? `${this.copy.autoEnableChip}: ${this.copy.onForGroup} ${group.autoEnabledClaGroupName}`
      : `${this.copy.autoEnableChip}: ${this.copy.on}`;
  }

  private resetSwitches(): void {
    this.switchRevision.update((count) => count + 1);
  }

  private initCanEnforce(): boolean {
    const state = this.state();
    return state.kind === 'ready' && state.canEnforce && this.claGroupId() !== '' && !this.userService.impersonating();
  }

  private initCanAdd(): boolean {
    const state = this.state();
    return state.kind === 'ready' && state.canCreate && !this.userService.impersonating();
  }

  private load(projectUid: string, keepCurrentRows: boolean): Observable<ProjectGitlabGroupsState> {
    const state$ = this.projectEasycla.getAccess(projectUid).pipe(
      switchMap(
        (access): Observable<ProjectGitlabGroupsState> =>
          access.permissions.gitlabOrganizationsView !== true
            ? of({ kind: 'no-access' })
            : this.projectEasycla.listGitlabGroups(projectUid).pipe(
                map(
                  (list): ProjectGitlabGroupsState => ({
                    kind: 'ready',
                    groups: list.groups,
                    canCreate: access.permissions.gitlabOrganizationsCreate === true,
                    canEnforce: access.permissions.gitlabRepositoriesUpdate === true,
                    canConfigure: access.permissions.gitlabOrganizationsConfigure === true,
                    canDisassociate: access.permissions.gitlabOrganizationDelete === true,
                  })
                )
              )
      ),
      catchError((error: unknown) => {
        const httpError = error instanceof HttpErrorResponse ? error : null;
        if (httpError?.status === 403) return of<ProjectGitlabGroupsState>({ kind: 'no-access' });
        console.error('Failed to load GitLab groups:', httpError?.status ?? 'unknown', httpError?.message ?? String(error));
        return of<ProjectGitlabGroupsState>({ kind: 'unavailable' });
      })
    );
    return keepCurrentRows ? state$ : state$.pipe(startWith(LOADING));
  }

  private validate(fullPath: string | null): string {
    if (!fullPath) return this.copy.invalidUrl;
    if (this.rows().some((row) => row.ownedByProject && isSameGitlabGroupPath(row.fullPath, fullPath))) return this.copy.duplicate;
    return '';
  }
}
