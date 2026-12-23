// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { ProjectGerritInstancesComponent } from '../project-gerrit-instances/project-gerrit-instances.component';
import { ProjectGithubOrganizationsComponent } from '../project-github-organizations/project-github-organizations.component';
import { ProjectGitlabGroupsComponent } from '../project-gitlab-groups/project-gitlab-groups.component';
import { ProjectRepositoriesComponent } from './project-repositories.component';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const CLA_GROUP_ID = '00000000-0000-4000-8000-0000000000c1';

@Component({ selector: 'lfx-project-github-organizations', template: '<p data-testid="github-stub">{{ projectUid() }} {{ claGroupId() }}</p>' })
class GithubStubComponent {
  public readonly projectUid = input.required<string>();
  public readonly projectName = input.required<string>();
  public readonly claGroupId = input.required<string>();
}

@Component({ selector: 'lfx-project-gitlab-groups', template: '<p data-testid="gitlab-stub">{{ projectUid() }} {{ projectName() }} {{ claGroupId() }}</p>' })
class GitlabStubComponent {
  public readonly projectUid = input.required<string>();
  public readonly projectName = input.required<string>();
  public readonly claGroupId = input.required<string>();
}

@Component({ selector: 'lfx-project-gerrit-instances', template: '<p data-testid="gerrit-stub">{{ projectUid() }} {{ claGroupId() }}</p>' })
class GerritStubComponent {
  public readonly projectUid = input.required<string>();
  public readonly projectName = input.required<string>();
  public readonly claGroupId = input.required<string>();
}

describe('ProjectRepositoriesComponent (#6712)', () => {
  beforeEach(() => {
    TestBed.overrideComponent(ProjectRepositoriesComponent, {
      remove: { imports: [ProjectGerritInstancesComponent, ProjectGithubOrganizationsComponent, ProjectGitlabGroupsComponent] },
      add: { imports: [GerritStubComponent, GithubStubComponent, GitlabStubComponent] },
    });
  });

  const render = () => {
    const fixture = TestBed.createComponent(ProjectRepositoriesComponent);
    fixture.componentRef.setInput('projectUid', PROJECT_UID);
    fixture.componentRef.setInput('projectName', 'Synthetic Project');
    fixture.componentRef.setInput('claGroupId', CLA_GROUP_ID);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const query = (id: string): HTMLElement | null => host.querySelector(`[data-testid="${id}"]`);
    return { fixture, query };
  };

  it('opens on GitHub, with GitLab and Gerrit offered beside it', () => {
    const { query } = render();

    expect(query('project-repositories-tab-github')?.getAttribute('aria-selected')).toBe('true');
    expect(query('project-repositories-tab-gitlab')?.getAttribute('aria-selected')).toBe('false');
    expect(query('project-repositories-tab-gerrit')?.getAttribute('aria-selected')).toBe('false');
    expect(query('github-stub')?.textContent).toContain(CLA_GROUP_ID);
    expect(query('gitlab-stub')).toBeNull();
  });

  it('shows the GitLab groups for the project when GitLab is chosen', () => {
    const { fixture, query } = render();

    query('project-repositories-tab-gitlab')?.click();
    fixture.detectChanges();

    expect(query('project-repositories-tab-gitlab')?.getAttribute('aria-selected')).toBe('true');
    expect(query('project-repositories-panel-gitlab')?.getAttribute('aria-labelledby')).toBe('project-repositories-tab-gitlab');
    expect(query('gitlab-stub')?.textContent).toContain(`${PROJECT_UID} Synthetic Project ${CLA_GROUP_ID}`);
    expect(query('github-stub')).toBeNull();
  });

  it("shows the CLA Group's Gerrit instances when Gerrit is chosen (#7435)", () => {
    const { fixture, query } = render();

    query('project-repositories-tab-gerrit')?.click();
    fixture.detectChanges();

    expect(query('project-repositories-tab-gerrit')?.getAttribute('aria-selected')).toBe('true');
    expect(query('project-repositories-panel-gerrit')?.getAttribute('aria-labelledby')).toBe('project-repositories-tab-gerrit');
    expect(query('gerrit-stub')?.textContent).toContain(`${PROJECT_UID} ${CLA_GROUP_ID}`);
    expect(query('github-stub')).toBeNull();
    expect(query('gitlab-stub')).toBeNull();
  });

  it.each([
    ['ArrowRight', 'gitlab'],
    ['End', 'gerrit'],
    ['ArrowLeft', 'gerrit'],
    ['Home', 'github'],
  ])('moves with %s to the %s tab and focuses it', (key, expected) => {
    const { fixture, query } = render();

    query('project-repositories-tabs')?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    fixture.detectChanges();

    expect(query(`project-repositories-tab-${expected}`)?.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(query(`project-repositories-tab-${expected}`));
  });
});
