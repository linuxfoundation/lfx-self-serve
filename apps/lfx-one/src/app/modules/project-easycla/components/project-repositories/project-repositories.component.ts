// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, ElementRef, inject, input, signal } from '@angular/core';
import { PROJECT_REPOSITORIES_COPY, PROJECT_REPOSITORIES_TABS } from '@lfx-one/shared/constants';
import type { ProjectRepositoriesTab } from '@lfx-one/shared/interfaces';

import { ProjectGerritInstancesComponent } from '../project-gerrit-instances/project-gerrit-instances.component';
import { ProjectGithubOrganizationsComponent } from '../project-github-organizations/project-github-organizations.component';
import { ProjectGitlabGroupsComponent } from '../project-gitlab-groups/project-gitlab-groups.component';

@Component({
  selector: 'lfx-project-repositories',
  imports: [ProjectGerritInstancesComponent, ProjectGithubOrganizationsComponent, ProjectGitlabGroupsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-repositories.component.html',
})
export class ProjectRepositoriesComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  public readonly projectUid = input.required<string>();
  public readonly projectName = input.required<string>();
  public readonly claGroupId = input.required<string>();

  protected readonly copy = PROJECT_REPOSITORIES_COPY;
  protected readonly tabs = PROJECT_REPOSITORIES_TABS;
  protected readonly activeTab = signal<ProjectRepositoriesTab>('github');

  protected selectTab(tab: ProjectRepositoriesTab): void {
    this.activeTab.set(tab);
  }

  protected onTabKeydown(event: KeyboardEvent): void {
    const ids = this.tabs.map((tab) => tab.id);
    const current = ids.indexOf(this.activeTab());
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (current + 1) % ids.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + ids.length) % ids.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = ids.length - 1;
    if (next === null) return;

    event.preventDefault();
    this.selectTab(ids[next]);
    this.host.nativeElement.querySelector<HTMLElement>(`#project-repositories-tab-${ids[next]}`)?.focus();
  }
}
