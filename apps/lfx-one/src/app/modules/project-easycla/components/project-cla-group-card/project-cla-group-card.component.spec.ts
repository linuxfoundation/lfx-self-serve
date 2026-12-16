// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PROJECT_CLA_GROUP_CARD_COPY } from '@lfx-one/shared/constants';
import type { ProjectClaGroup } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { ProjectClaGroupCardComponent } from './project-cla-group-card.component';

function claGroup(overrides: Partial<ProjectClaGroup> = {}): ProjectClaGroup {
  return {
    claGroupId: '11111111-1111-4111-8111-111111111111',
    claGroupName: 'Synthetic Project CLA',
    claGroupDescription: 'Contributions to Synthetic hosted projects',
    foundationLevelCla: false,
    foundationSfid: 'a09000000000001AAA',
    foundationName: 'Synthetic Foundation',
    iclaEnabled: true,
    cclaEnabled: true,
    cclaRequiresIcla: false,
    templateId: 'synthetic-template',
    customTemplate: false,
    repositoriesCount: 7,
    totalSignatures: 42,
    setupCompletionPct: 100,
    projects: [
      { projectSfid: 'a09000000000002AAA', projectName: 'Alpha', repositoriesCount: 4 },
      { projectSfid: 'a09000000000003AAA', projectName: 'Beta', repositoriesCount: 3 },
    ],
    ...overrides,
  };
}

describe('ProjectClaGroupCardComponent', () => {
  let fixture: ComponentFixture<ProjectClaGroupCardComponent>;

  const query = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  const text = (id: string): string => query(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const stat = (id: string): { label: string; value: string } => ({
    label: query(id)?.querySelector('dt')?.textContent?.trim() ?? '',
    value: query(id)?.querySelector('dd')?.textContent?.trim() ?? '',
  });

  const render = (group: ProjectClaGroup): void => {
    fixture = TestBed.createComponent(ProjectClaGroupCardComponent);
    fixture.componentRef.setInput('group', group);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ProjectClaGroupCardComponent] }).compileComponents();
  });

  it('shows the name, description, counts and enrolled project names', () => {
    render(claGroup());

    expect(text('project-cla-group-card-name')).toBe('Synthetic Project CLA');
    expect(text('project-cla-group-card-description')).toBe('Contributions to Synthetic hosted projects');
    expect(stat('project-cla-group-card-projects-count')).toEqual({ label: PROJECT_CLA_GROUP_CARD_COPY.projectsCovered, value: '2' });
    expect(stat('project-cla-group-card-repositories-count')).toEqual({ label: PROJECT_CLA_GROUP_CARD_COPY.repositories, value: '7' });
    expect(stat('project-cla-group-card-signatures-count')).toEqual({ label: PROJECT_CLA_GROUP_CARD_COPY.signatures, value: '42' });
    const projects = Array.from(fixture.nativeElement.querySelectorAll('[data-testid="project-cla-group-card-project"]')).map((el) =>
      (el as HTMLElement).textContent?.trim()
    );
    expect(projects).toEqual(['Alpha', 'Beta']);
  });

  it('marks both CLA types as enabled when the group has ICLA and CCLA', () => {
    render(claGroup());

    expect(text('project-cla-group-card-ccla-on')).toBe(PROJECT_CLA_GROUP_CARD_COPY.corporateCla);
    expect(text('project-cla-group-card-icla-on')).toBe(PROJECT_CLA_GROUP_CARD_COPY.individualCla);
    expect(query('project-cla-group-card-ccla-off')).toBeNull();
    expect(query('project-cla-group-card-icla-off')).toBeNull();
    expect(text('project-cla-group-card-ccla-state')).toBe(PROJECT_CLA_GROUP_CARD_COPY.enabled);
    expect(text('project-cla-group-card-icla-state')).toBe(PROJECT_CLA_GROUP_CARD_COPY.enabled);
  });

  it('shows a Corporate-only group with Individual CLA turned off', () => {
    render(claGroup({ iclaEnabled: false }));

    expect(query('project-cla-group-card-ccla-on')).not.toBeNull();
    expect(query('project-cla-group-card-icla-on')).toBeNull();
    expect(text('project-cla-group-card-icla-off')).toBe(PROJECT_CLA_GROUP_CARD_COPY.individualCla);
    expect(text('project-cla-group-card-ccla-state')).toBe(PROJECT_CLA_GROUP_CARD_COPY.enabled);
    expect(text('project-cla-group-card-icla-state')).toBe(PROJECT_CLA_GROUP_CARD_COPY.notEnabled);
  });

  it('shows an Individual-only group with Corporate CLA turned off', () => {
    render(claGroup({ cclaEnabled: false }));

    expect(query('project-cla-group-card-icla-on')).not.toBeNull();
    expect(query('project-cla-group-card-ccla-on')).toBeNull();
    expect(text('project-cla-group-card-ccla-off')).toBe(PROJECT_CLA_GROUP_CARD_COPY.corporateCla);
    expect(text('project-cla-group-card-ccla-state')).toBe(PROJECT_CLA_GROUP_CARD_COPY.notEnabled);
    expect(text('project-cla-group-card-icla-state')).toBe(PROJECT_CLA_GROUP_CARD_COPY.enabled);
  });

  it('leaves out the description and project list when the group has neither', () => {
    render(claGroup({ claGroupDescription: '', projects: [] }));

    expect(query('project-cla-group-card-description')).toBeNull();
    expect(query('project-cla-group-card-projects')).toBeNull();
    expect(stat('project-cla-group-card-projects-count')).toEqual({ label: PROJECT_CLA_GROUP_CARD_COPY.projectsCovered, value: '0' });
  });

  it('uses the singular label for a count of 1', () => {
    render(
      claGroup({ projects: [{ projectSfid: 'a09000000000002AAA', projectName: 'Alpha', repositoriesCount: 1 }], repositoriesCount: 1, totalSignatures: 1 })
    );

    expect(stat('project-cla-group-card-projects-count')).toEqual({ label: PROJECT_CLA_GROUP_CARD_COPY.projectCovered, value: '1' });
    expect(stat('project-cla-group-card-repositories-count')).toEqual({ label: PROJECT_CLA_GROUP_CARD_COPY.repository, value: '1' });
    expect(stat('project-cla-group-card-signatures-count')).toEqual({ label: PROJECT_CLA_GROUP_CARD_COPY.signature, value: '1' });
  });

  it('uses the plural label for a count of 2', () => {
    render(claGroup({ repositoriesCount: 2, totalSignatures: 2 }));

    expect(stat('project-cla-group-card-projects-count')).toEqual({ label: PROJECT_CLA_GROUP_CARD_COPY.projectsCovered, value: '2' });
    expect(stat('project-cla-group-card-repositories-count')).toEqual({ label: PROJECT_CLA_GROUP_CARD_COPY.repositories, value: '2' });
    expect(stat('project-cla-group-card-signatures-count')).toEqual({ label: PROJECT_CLA_GROUP_CARD_COPY.signatures, value: '2' });
  });

  it('offers no actions: no buttons and no links', () => {
    render(claGroup());

    expect(fixture.nativeElement.querySelector('button')).toBeNull();
    expect(fixture.nativeElement.querySelector('a')).toBeNull();
  });
});
