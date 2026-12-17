// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { ChangeDetectionStrategy, Component, computed, inject, input, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { environment } from '@environments/environment';
import { PROJECT_GITHUB_ORG_COPY, PROJECT_GITHUB_ORGS_LOADING_STATE as LOADING } from '@lfx-one/shared/constants';
import type { ProjectGithubOrganization, ProjectGithubOrganizationsState } from '@lfx-one/shared/interfaces';
import { buildGithubInstallInstructions, isValidGithubOrgName } from '@lfx-one/shared/utils';
import { ButtonComponent } from '@components/button/button.component';
import { TagComponent } from '@components/tag/tag.component';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { catchError, combineLatest, map, Observable, of, startWith, switchMap } from 'rxjs';

import { githubOrgAddErrorCopy } from '../../project-easycla.utils';

@Component({
  selector: 'lfx-project-github-organizations',
  imports: [ReactiveFormsModule, DialogModule, ButtonComponent, TagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-github-organizations.component.html',
})
export class ProjectGithubOrganizationsComponent {
  private readonly projectEasycla = inject(ProjectEasyclaService);
  private readonly userService = inject(UserService);
  private readonly messageService = inject(MessageService);
  private readonly clipboard = inject(Clipboard);

  public readonly projectUid = input.required<string>();
  public readonly projectName = input.required<string>();

  protected readonly nameControl = new FormControl('', { nonNullable: true });

  protected readonly copy = PROJECT_GITHUB_ORG_COPY;
  protected readonly appUrl = environment.urls.easyclaGithubApp;
  protected readonly addError = signal('');
  protected readonly adding = signal(false);
  protected readonly installOrganization = signal<string | null>(null);
  private readonly reload = signal(0);

  protected readonly state: Signal<ProjectGithubOrganizationsState> = this.initState();
  protected readonly organizations = computed((): ProjectGithubOrganization[] => this.initOrganizations());
  protected readonly canAdd = computed((): boolean => this.initCanAdd());

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.connect();
  }

  protected connect(): void {
    const name = this.nameControl.value.trim();
    const error = this.validate(name);
    this.addError.set(error);
    if (error) return;

    this.adding.set(true);
    this.projectEasycla.addGithubOrganization(this.projectUid(), name).subscribe({
      next: (organization) => {
        this.adding.set(false);
        this.nameControl.reset();
        this.installOrganization.set(organization.organizationName || name);
      },
      error: (failure: unknown) => {
        this.adding.set(false);
        this.addError.set(githubOrgAddErrorCopy(failure));
      },
    });
  }

  protected openInstall(organizationName: string): void {
    this.installOrganization.set(organizationName);
  }

  /** Every way out of the install dialog reloads the list, because there is no callback from GitHub. */
  protected closeInstall(): void {
    this.installOrganization.set(null);
    this.reload.update((count) => count + 1);
  }

  protected onDialogVisibleChange(visible: boolean): void {
    if (!visible) this.closeInstall();
  }

  protected copyInstructions(): void {
    const organizationName = this.installOrganization();
    if (!organizationName) return;

    const text = buildGithubInstallInstructions({ organizationName, projectName: this.projectName(), appUrl: this.appUrl });
    if (this.clipboard.copy(text)) {
      this.messageService.add({ severity: 'success', summary: this.copy.copyInstructions, detail: this.copy.copied });
    } else {
      this.messageService.add({ severity: 'error', summary: this.copy.copyInstructions, detail: this.copy.copyFailed });
    }
  }

  protected retry(): void {
    this.reload.update((count) => count + 1);
  }

  protected repositoryLabel(organization: ProjectGithubOrganization): string {
    return `${organization.repositoryCount} ${organization.repositoryCount === 1 ? this.copy.repository : this.copy.repositories}`;
  }

  private initState(): Signal<ProjectGithubOrganizationsState> {
    return toSignal(combineLatest([toObservable(this.projectUid), toObservable(this.reload)]).pipe(switchMap(([projectUid]) => this.load(projectUid))), {
      initialValue: LOADING,
    });
  }

  private initOrganizations(): ProjectGithubOrganization[] {
    const state = this.state();
    return state.kind === 'ready' ? state.organizations : [];
  }

  private initCanAdd(): boolean {
    const state = this.state();
    return state.kind === 'ready' && state.canCreate && !this.userService.impersonating();
  }

  private load(projectUid: string): Observable<ProjectGithubOrganizationsState> {
    return this.projectEasycla.getAccess(projectUid).pipe(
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
                  })
                )
              )
      ),
      catchError(() => of<ProjectGithubOrganizationsState>({ kind: 'unavailable' })),
      startWith(LOADING)
    );
  }

  private validate(name: string): string {
    if (!isValidGithubOrgName(name)) return this.copy.invalidName;
    const lower = name.toLowerCase();
    if (this.organizations().some((organization) => organization.organizationName.toLowerCase() === lower)) return this.copy.duplicate;
    return '';
  }
}
