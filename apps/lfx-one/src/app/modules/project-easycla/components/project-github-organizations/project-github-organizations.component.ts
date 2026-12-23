// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, linkedSignal, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { environment } from '@environments/environment';
import { PROJECT_GITHUB_ORG_COPY, PROJECT_GITHUB_ORGS_LOADING_STATE as LOADING } from '@lfx-one/shared/constants';
import type { ProjectGithubOrganizationRow, ProjectGithubOrganizationsReadyState, ProjectGithubOrganizationsState } from '@lfx-one/shared/interfaces';
import { githubOrgRowState, isValidGithubOrgName } from '@lfx-one/shared/utils';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { TagComponent } from '@components/tag/tag.component';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { UserService } from '@services/user.service';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { catchError, map, Observable, of, startWith, switchMap, take, tap } from 'rxjs';

import { githubOrgAddErrorCopy } from '../../project-easycla.utils';
import {
  ProjectGithubInstallDialogComponent,
  projectGithubInstallDialogConfig,
} from '../project-github-install-dialog/project-github-install-dialog.component';
import { ProjectGithubRepositoriesComponent } from '../project-github-repositories/project-github-repositories.component';

@Component({
  selector: 'lfx-project-github-organizations',
  imports: [ButtonComponent, InputTextComponent, ProjectGithubRepositoriesComponent, TagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-github-organizations.component.html',
})
export class ProjectGithubOrganizationsComponent {
  private readonly projectEasycla = inject(ProjectEasyclaService);
  private readonly userService = inject(UserService);
  private readonly dialogService = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly projectUid = input.required<string>();
  public readonly projectName = input.required<string>();
  public readonly claGroupId = input.required<string>();

  protected readonly addForm = new FormGroup({ organizationName: new FormControl('', { nonNullable: true }) });

  protected readonly copy = PROJECT_GITHUB_ORG_COPY;
  protected readonly addError = signal('');
  protected readonly adding = signal(false);
  private readonly reload = signal(0);
  private readonly selectedName = signal('');
  protected readonly listWriteRevision = signal(0);

  protected readonly state: Signal<ProjectGithubOrganizationsState> = this.initState();
  protected readonly listRevision = linkedSignal<ProjectGithubOrganizationsState, number>({
    source: this.state,
    computation: (_state, previous) => (previous?.value ?? 0) + 1,
  });
  protected readonly rows = computed((): ProjectGithubOrganizationRow[] => this.initRows());
  protected readonly canAdd = computed((): boolean => this.initCanAdd());
  protected readonly selected = computed((): ProjectGithubOrganizationRow | null => this.initSelected());
  protected readonly canEnforce = computed((): boolean => this.readyAndNotImpersonating((state) => state.canEnforce));
  protected readonly canDisassociate = computed((): boolean => this.readyAndNotImpersonating((state) => state.canDisassociate));

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.connect();
  }

  protected connect(): void {
    if (!this.canAdd() || this.adding()) return;
    const name = this.addForm.controls.organizationName.value.trim();
    const error = this.validate(name);
    this.addError.set(error);
    if (error) return;

    this.adding.set(true);
    this.projectEasycla
      .addGithubOrganization(this.projectUid(), name)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (organization) => {
          this.adding.set(false);
          this.addForm.reset();
          this.openInstall(organization.organizationName || name);
        },
        error: (failure: unknown) => {
          this.adding.set(false);
          this.addError.set(githubOrgAddErrorCopy(failure));
        },
      });
  }

  protected openInstall(organizationName: string): void {
    const ref = this.dialogService.open(
      ProjectGithubInstallDialogComponent,
      projectGithubInstallDialogConfig({ organizationName, projectName: this.projectName(), appUrl: environment.urls.easyclaGithubApp })
    ) as DynamicDialogRef | null;
    ref?.onDestroy.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.retry());
  }

  protected select(organizationName: string): void {
    this.selectedName.set(organizationName);
  }

  protected retry(): void {
    this.reload.update((count) => count + 1);
  }

  private initState(): Signal<ProjectGithubOrganizationsState> {
    const writeRevision = computed(() => this.projectEasycla.githubWriteRevision(this.projectUid()));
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

  private initRows(): ProjectGithubOrganizationRow[] {
    const state = this.state();
    if (state.kind !== 'ready') return [];
    return state.organizations.map((organization) => ({
      ...organization,
      rowState: githubOrgRowState(organization),
      repositoryLabel: `${organization.repositoryCount} ${organization.repositoryCount === 1 ? this.copy.repository : this.copy.repositories}`,
      installLabel: `${this.copy.install} ${this.copy.installFor} github.com/${organization.organizationName}`,
    }));
  }

  private initCanAdd(): boolean {
    return this.readyAndNotImpersonating((state) => state.canCreate);
  }

  private readyAndNotImpersonating(allowed: (state: ProjectGithubOrganizationsReadyState) => boolean): boolean {
    const state = this.state();
    return state.kind === 'ready' && allowed(state) && !this.userService.impersonating();
  }

  private initSelected(): ProjectGithubOrganizationRow | null {
    const rows = this.rows();
    const lower = this.selectedName().toLowerCase();
    return rows.find((row) => row.organizationName.toLowerCase() === lower) ?? rows[0] ?? null;
  }

  private load(projectUid: string, keepCurrentRows: boolean): Observable<ProjectGithubOrganizationsState> {
    const state$ = this.projectEasycla.getAccess(projectUid).pipe(
      switchMap(
        (access): Observable<ProjectGithubOrganizationsState> =>
          access.permissions.githubOrganizationsView !== true
            ? of({ kind: 'no-access' })
            : this.projectEasycla.listGithubOrganizations(projectUid).pipe(
                map(
                  (list): ProjectGithubOrganizationsState => ({
                    kind: 'ready',
                    organizations: list.organizations,
                    canCreate: access.permissions.githubOrganizationsCreate === true,
                    canEnforce: access.permissions.githubRepositoriesCreate === true && access.permissions.githubRepositoryRemove === true,
                    canDisassociate: access.permissions.githubOrganizationRemove === true,
                  })
                )
              )
      ),
      catchError((error: unknown) => {
        const httpError = error instanceof HttpErrorResponse ? error : null;
        if (httpError?.status === 403) return of<ProjectGithubOrganizationsState>({ kind: 'no-access' });
        console.error('Failed to load GitHub organizations:', httpError?.status ?? 'unknown', httpError?.message ?? String(error));
        return of<ProjectGithubOrganizationsState>({ kind: 'unavailable' });
      })
    );
    return keepCurrentRows ? state$ : state$.pipe(startWith(LOADING));
  }

  private validate(name: string): string {
    if (!isValidGithubOrgName(name)) return this.copy.invalidName;
    const lower = name.toLowerCase();
    if (this.rows().some((row) => row.organizationName.toLowerCase() === lower)) return this.copy.duplicate;
    return '';
  }
}
