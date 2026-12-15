// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PROJECT_CLA_TEMPLATE_COPY } from '@lfx-one/shared/constants';
import type { ProjectClaGroupDetail } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { ProjectClaGroupTemplateComponent } from './project-cla-group-template.component';

const ICLA_PDF = 'https://files.example.org/icla.pdf';
const CCLA_PDF = 'https://files.example.org/ccla.pdf';

function detail(overrides: Partial<ProjectClaGroupDetail> = {}): ProjectClaGroupDetail {
  return {
    claGroupId: '11111111-1111-4111-8111-111111111111',
    claGroupName: 'Synthetic Project CLA',
    claGroupDescription: '',
    foundationLevelCla: false,
    foundationSfid: 'a09000000000001AAA',
    foundationName: 'Synthetic Foundation',
    iclaEnabled: true,
    cclaEnabled: true,
    cclaRequiresIcla: false,
    templateId: 'synthetic-template',
    customTemplate: false,
    repositoriesCount: 0,
    totalSignatures: 0,
    setupCompletionPct: 100,
    projects: [],
    templateName: 'Apache Style',
    iclaPdfUrl: null,
    cclaPdfUrl: null,
    ...overrides,
  };
}

describe('ProjectClaGroupTemplateComponent (#7227)', () => {
  let fixture: ComponentFixture<ProjectClaGroupTemplateComponent>;

  const query = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  const text = (id: string): string => query(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  const render = (group: ProjectClaGroupDetail, isLfStaff = false): void => {
    fixture = TestBed.createComponent(ProjectClaGroupTemplateComponent);
    fixture.componentRef.setInput('group', group);
    fixture.componentRef.setInput('isLfStaff', isLfStaff);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ProjectClaGroupTemplateComponent] }).compileComponents();
  });

  it('offers an ICLA and a CCLA sub-tab when both types are enabled, ICLA first', () => {
    render(detail());

    expect(text('project-cla-template-tab-icla')).toBe(PROJECT_CLA_TEMPLATE_COPY.iclaTab);
    expect(text('project-cla-template-tab-ccla')).toBe(PROJECT_CLA_TEMPLATE_COPY.cclaTab);
    expect(query('project-cla-template-tab-icla')?.getAttribute('aria-selected')).toBe('true');
    expect(text('project-cla-template-name')).toBe('Apache Style');
  });

  it.each([
    ['ICLA only', { cclaEnabled: false }, 'icla', 'ccla'],
    ['CCLA only', { iclaEnabled: false }, 'ccla', 'icla'],
  ])('offers only the enabled sub-tab for a %s group', (_case, overrides, shown, hidden) => {
    render(detail(overrides));

    expect(query(`project-cla-template-tab-${shown}`)).not.toBeNull();
    expect(query(`project-cla-template-tab-${hidden}`)).toBeNull();
  });

  it('gives LF staff a Download link per type that opens the PDF in a new tab', () => {
    render(detail({ iclaPdfUrl: ICLA_PDF, cclaPdfUrl: CCLA_PDF }), true);

    const download = query('project-cla-template-download');
    expect(download?.getAttribute('href')).toBe(ICLA_PDF);
    expect(download?.getAttribute('target')).toBe('_blank');
    expect(download?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(download?.getAttribute('aria-label')).toBe(PROJECT_CLA_TEMPLATE_COPY.downloadIcla);

    query('project-cla-template-tab-ccla')?.click();
    fixture.detectChanges();

    expect(query('project-cla-template-download')?.getAttribute('href')).toBe(CCLA_PDF);
    expect(query('project-cla-template-tab-ccla')?.getAttribute('aria-selected')).toBe('true');
  });

  it('tells someone who is not LF staff that the PDFs are for LF staff, with no link', () => {
    render(detail());

    expect(query('project-cla-template-download')).toBeNull();
    expect(text('project-cla-template-staff-only')).toBe(PROJECT_CLA_TEMPLATE_COPY.staffOnly);
  });

  it('tells LF staff when EasyCLA has no PDF for the selected type', () => {
    render(detail({ iclaPdfUrl: ICLA_PDF }), true);

    query('project-cla-template-tab-ccla')?.click();
    fixture.detectChanges();

    expect(query('project-cla-template-download')).toBeNull();
    expect(text('project-cla-template-no-pdf')).toBe(PROJECT_CLA_TEMPLATE_COPY.noPdf);
  });

  it('shows a custom template as locked, with contact support to change it', () => {
    render(detail({ templateId: '', customTemplate: true, templateName: '' }));

    expect(text('project-cla-template-custom-locked')).toBe(PROJECT_CLA_TEMPLATE_COPY.customLocked);
    expect(text('project-cla-template-name')).toBe(PROJECT_CLA_TEMPLATE_COPY.custom);
  });

  it('shows no lock for a standard template', () => {
    render(detail());

    expect(query('project-cla-template-custom-locked')).toBeNull();
  });

  it('shows a dash when the template name could not be read', () => {
    render(detail({ templateName: '' }));

    expect(text('project-cla-template-name')).toBe(PROJECT_CLA_TEMPLATE_COPY.unknownName);
  });

  it('moves between sub-tabs with the arrow keys', () => {
    render(detail());

    query('project-cla-template-tab-icla')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();

    expect(query('project-cla-template-tab-ccla')?.getAttribute('aria-selected')).toBe('true');
  });

  it('says so when the group has no CLA type enabled', () => {
    render(detail({ iclaEnabled: false, cclaEnabled: false }));

    expect(text('project-cla-template-no-types')).toBe(PROJECT_CLA_TEMPLATE_COPY.noTypes);
    expect(query('project-cla-template-panel')).toBeNull();
  });

  it('offers no edit or delete action', () => {
    render(detail({ iclaPdfUrl: ICLA_PDF }), true);

    const labels = Array.from(fixture.nativeElement.querySelectorAll('button')).map((button) => (button as HTMLElement).textContent?.trim());
    expect(labels).toEqual([PROJECT_CLA_TEMPLATE_COPY.iclaTab, PROJECT_CLA_TEMPLATE_COPY.cclaTab]);
  });
});
