// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, linkedSignal, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { GITHUB_REPOSITORY_ENFORCE_MAX, PROJECT_CLA_ERROR_CODES, PROJECT_GITHUB_REPO_COPY, PROJECT_GITHUB_REPOS_PAGE_SIZE } from '@lfx-one/shared/constants';
import type {
  ProjectGithubEnforceAllPlan,
  ProjectGithubOrganization,
  ProjectGithubOrganizationConfig,
  ProjectGithubRepositoryRow,
} from '@lfx-one/shared/interfaces';
import { githubOrgDisassociateBlock, githubOrgEnforceAllPlan, githubRepoLockReason, githubRepoRowState, isSameClaGroup } from '@lfx-one/shared/utils';
import { ButtonComponent } from '@components/button/button.component';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import { ToggleComponent } from '@components/toggle/toggle.component';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { concatMap, filter, from, Observable, ReplaySubject, take, tap } from 'rxjs';

import {
  ProjectGithubOrgSettingsDialogComponent,
  projectGithubOrgSettingsDialogConfig,
} from '../project-github-org-settings-dialog/project-github-org-settings-dialog.component';

@Component({
  selector: 'lfx-project-github-repositories',
  imports: [ButtonComponent, ConfirmDialogModule, TableComponent, TagComponent, ToggleComponent],
  providers: [ConfirmationService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-github-repositories.component.html',
})
export class ProjectGithubRepositoriesComponent {
  private readonly projectEasycla = inject(ProjectEasyclaService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly dialogService = inject(DialogService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  public readonly projectUid = input.required<string>();
  public readonly projectName = input.required<string>();
  public readonly claGroupId = input.required<string>();
  public readonly githubOrg = input.required<ProjectGithubOrganization>();
  /** Changes each time the parent receives a fresh organization list. */
  public readonly listRevision = input<number>(0);
  public readonly canEnforce = input<boolean>(false);
  public readonly canManage = input<boolean>(false);
  public readonly canDisassociate = input<boolean>(false);
  public readonly changed = output<void>();

  protected readonly copy = PROJECT_GITHUB_REPO_COPY;
  protected readonly pageSize = PROJECT_GITHUB_REPOS_PAGE_SIZE;
  protected readonly busy = signal(false);
  private readonly revision = signal(0);
  private readonly staleOrgs = signal<ReadonlyMap<string, number>>(new Map());
  private destroyed = false;
  private settingsDialog: DynamicDialogRef | null = null;
  protected readonly switchVersion = this.revision.asReadonly();
  private readonly writeRevision = computed((): number => this.projectEasycla.githubWriteRevision(this.projectUid()));
  private readonly writeRevisionAtList = linkedSignal<number, number>({
    source: this.listRevision,
    computation: () => untracked(this.writeRevision),
  });
  // Rows from before the post-write reload can lack the repository ID EasyCLA just created.
  // A new reload cancels any older one in flight, so only the post-write list changes the revision.
  protected readonly locked = computed((): boolean => this.initLocked());

  protected readonly rows = computed((): ProjectGithubRepositoryRow[] => this.initRows());
  protected readonly enforceAll = computed((): ProjectGithubEnforceAllPlan => githubOrgEnforceAllPlan(this.rows(), this.claGroupId()));
  protected readonly headerSwitchKey = computed((): string => `${this.switchVersion()}:${this.enforceAll().allEnforced}`);
  protected readonly autoEnableLabel = computed((): string => this.initAutoEnableLabel());
  protected readonly branchProtectionLabel = computed(
    (): string => `${this.copy.branchProtectionChip}: ${this.githubOrg().branchProtectionEnabled ? this.copy.on : this.copy.off}`
  );

  public constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.settingsDialog?.close();
    });
  }

  protected onToggle(row: ProjectGithubRepositoryRow, checked: boolean): void {
    if (!this.canEnforce() || this.locked() || (row.rowState === 'unreachable' && (checked || !row.enforced))) {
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
      accept: () => (checked ? this.enforce([row.githubId]) : this.unenforce([this.currentRepositoryId(row)])),
      reject: () => this.resetSwitches(),
    });
  }

  protected onToggleAll(checked: boolean): void {
    const plan = this.enforceAll();
    if (!this.canEnforce() || this.locked() || plan.disabled) {
      this.resetSwitches();
      return;
    }
    const orgName = this.githubOrg().organizationName;
    this.confirmationService.confirm({
      header: checked ? this.copy.enforceAllTitle : this.copy.unenforceAllTitle,
      message: `${this.copy.allPromptPrefix} github.com/${orgName} ${this.copy.allPromptSuffix}`,
      acceptLabel: checked ? this.copy.enforceTitle : this.copy.unenforceTitle,
      rejectLabel: this.copy.cancel,
      acceptButtonStyleClass: 'p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => (checked ? this.enforce(plan.enforceGithubIds) : this.unenforce(plan.unenforceRepositoryIds)),
      reject: () => this.resetSwitches(),
    });
  }

  protected openSettings(): void {
    if (!this.canManage()) return;
    const organization = this.githubOrg();
    this.settingsDialog?.close();
    const ref = this.dialogService.open(
      ProjectGithubOrgSettingsDialogComponent,
      projectGithubOrgSettingsDialogConfig({
        organizationName: organization.organizationName,
        config: { autoEnabled: organization.autoEnabled, branchProtectionEnabled: organization.branchProtectionEnabled },
        save: (config: ProjectGithubOrganizationConfig) => this.saveSettings(organization.organizationName, config),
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
        this.messageService.add({ severity: 'success', summary: this.copy.settingsTitle, detail: this.copy.saved });
        this.changed.emit();
      });
  }

  protected configureApp(): void {
    const url = this.githubOrg().configureUrl;
    if (!this.canManage() || !url) return;
    this.confirmationService.confirm({
      header: this.copy.configureTitle,
      message: `${this.copy.configurePrompt} ${this.copy.configureOwnerNote}`,
      acceptLabel: this.copy.configureContinue,
      rejectLabel: this.copy.cancel,
      acceptButtonStyleClass: 'p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => this.document.defaultView?.open(url, '_blank', 'noopener,noreferrer'),
    });
  }

  protected disassociate(): void {
    if (!this.canDisassociate() || this.locked()) return;
    const { organizationName: orgName, repositories } = this.githubOrg();
    const block = githubOrgDisassociateBlock(repositories);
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
      message: `${this.copy.disassociatePrompt} github.com/${orgName} ${this.copy.disassociateFrom} ${this.projectName()}? ${this.copy.disassociateConsequence}`,
      acceptLabel: this.copy.disassociateTitle,
      rejectLabel: this.copy.cancel,
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => this.runDisassociate(orgName),
    });
  }

  private enforce(githubIds: string[]): void {
    const chunks: string[][] = [];
    for (let start = 0; start < githubIds.length; start += GITHUB_REPOSITORY_ENFORCE_MAX) {
      chunks.push(githubIds.slice(start, start + GITHUB_REPOSITORY_ENFORCE_MAX));
    }
    const organizationName = this.githubOrg().organizationName;
    const total = githubIds.length;
    this.runWrites(
      chunks.map((chunk) => () => this.projectEasycla.enforceGithubRepositories(this.projectUid(), this.claGroupId(), { organizationName, githubIds: chunk })),
      this.copy.enforced,
      (done: number) =>
        done > 0
          ? `${this.copy.enforcedPartPrefix} ${Math.min(done * GITHUB_REPOSITORY_ENFORCE_MAX, total)} ${this.copy.partOf} ${total} ${this.copy.partSuffix}`
          : this.copy.enforceFailed
    );
  }

  private unenforce(requestedIds: string[]): void {
    const repositoryIds = requestedIds.filter((repositoryId) => repositoryId !== '');
    if (repositoryIds.length === 0) {
      this.resetSwitches();
      this.emitChanged(this.githubOrg().organizationName);
      return;
    }
    const total = repositoryIds.length;
    this.runWrites(
      repositoryIds.map((repositoryId) => () => this.projectEasycla.unenforceGithubRepository(this.projectUid(), repositoryId)),
      this.copy.unenforced,
      (done: number) =>
        total > 1 && done > 0 ? `${this.copy.unenforcedPartPrefix} ${done} ${this.copy.partOf} ${total} ${this.copy.partSuffix}` : this.copy.unenforceFailed
    );
  }

  private runWrites(writes: (() => Observable<void>)[], success: string, failure: (done: number) => string): void {
    if (writes.length === 0) {
      this.resetSwitches();
      return;
    }
    const written = this.githubOrg().organizationName;
    this.busy.set(true);
    let done = 0;
    this.projectEasycla.trackGithubWrites(this.projectUid(), from(writes).pipe(concatMap((write) => write()))).subscribe({
      next: () => done++,
      error: () => {
        this.busy.set(false);
        this.resetSwitches();
        this.messageService.add({ severity: 'error', summary: this.copy.enforceColumn, detail: failure(done) });
        this.emitChanged(written);
      },
      complete: () => {
        this.busy.set(false);
        this.messageService.add({ severity: 'success', summary: this.copy.enforceColumn, detail: success });
        this.emitChanged(written);
      },
    });
  }

  private runDisassociate(organizationName: string): void {
    this.busy.set(true);
    this.projectEasycla.disassociateGithubOrganization(this.projectUid(), organizationName).subscribe({
      next: () => {
        this.busy.set(false);
        this.messageService.add({ severity: 'success', summary: this.copy.disassociateTitle, detail: this.copy.disassociated });
        this.emitChanged(organizationName);
      },
      error: (failure: unknown) => {
        this.busy.set(false);
        const blocked = failure instanceof HttpErrorResponse && failure.error?.code === PROJECT_CLA_ERROR_CODES.orgHasEnforcedRepositories;
        this.messageService.add({
          severity: 'error',
          summary: this.copy.disassociateTitle,
          detail: blocked ? this.copy.disassociateBlocked : this.copy.disassociateFailed,
        });
        this.emitChanged(organizationName);
      },
    });
  }

  private saveSettings(organizationName: string, config: ProjectGithubOrganizationConfig): Observable<void> {
    const result = new ReplaySubject<void>(1);
    this.projectEasycla.updateGithubOrganizationConfig(this.projectUid(), this.claGroupId(), organizationName, config).subscribe({
      next: () => {
        if (this.destroyed) this.messageService.add({ severity: 'success', summary: this.copy.settingsTitle, detail: this.copy.saved });
        result.next();
        result.complete();
      },
      error: (failure: unknown) => {
        if (this.destroyed) this.messageService.add({ severity: 'error', summary: this.copy.settingsTitle, detail: this.copy.saveFailed });
        result.error(failure);
      },
    });
    return result.asObservable();
  }

  private emitChanged(organizationName: string): void {
    if (this.destroyed) return;
    this.staleOrgs.update((stale) => new Map(stale).set(orgKey(organizationName), this.listRevision()));
    this.changed.emit();
  }

  private currentRepositoryId(row: ProjectGithubRepositoryRow): string {
    const match = this.githubOrg().repositories.find((repository) => (row.githubId ? repository.githubId === row.githubId : repository.name === row.name));
    return match?.repositoryId ?? '';
  }

  private resetSwitches(): void {
    this.revision.update((count) => count + 1);
  }

  private initLocked(): boolean {
    return (
      this.busy() ||
      this.projectEasycla.githubWriteInFlight(this.projectUid()) ||
      this.writeRevision() !== this.writeRevisionAtList() ||
      this.staleOrgs().get(orgKey(this.githubOrg().organizationName)) === this.listRevision()
    );
  }

  private initRows(): ProjectGithubRepositoryRow[] {
    this.revision();
    const claGroupId = this.claGroupId();
    return this.githubOrg().repositories.map((repository) => ({
      ...repository,
      rowState: githubRepoRowState(repository, claGroupId),
      lockReason: githubRepoLockReason(repository, claGroupId),
      url: `https://github.com/${repository.name}`,
      switchLabel: `${this.copy.enforceFor} ${repository.name}`,
    }));
  }

  private initAutoEnableLabel(): string {
    const { autoEnabled, autoEnabledClaGroupId, autoEnabledClaGroupName } = this.githubOrg();
    if (!autoEnabled) return `${this.copy.autoEnableChip}: ${this.copy.off}`;
    const otherGroup = autoEnabledClaGroupId !== '' && !isSameClaGroup(autoEnabledClaGroupId, this.claGroupId());
    return otherGroup && autoEnabledClaGroupName
      ? `${this.copy.autoEnableChip}: ${this.copy.onForGroup} ${autoEnabledClaGroupName}`
      : `${this.copy.autoEnableChip}: ${this.copy.on}`;
  }
}

function orgKey(organizationName: string): string {
  return organizationName.toLowerCase();
}
