// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, PLATFORM_ID, signal } from '@angular/core';
import { PROJECT_CLA_TEMPLATE_COPY } from '@lfx-one/shared/constants';
import type { ProjectClaGroupDetail, ProjectClaTemplateType } from '@lfx-one/shared/interfaces';

@Component({
  selector: 'lfx-project-cla-group-template',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-cla-group-template.component.html',
})
export class ProjectClaGroupTemplateComponent {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  public readonly group = input.required<ProjectClaGroupDetail>();
  public readonly isLfStaff = input.required<boolean>();

  protected readonly copy = PROJECT_CLA_TEMPLATE_COPY;
  private readonly chosenType = signal<ProjectClaTemplateType | null>(null);

  protected readonly types = computed((): ProjectClaTemplateType[] => this.initTypes());
  protected readonly activeType = computed((): ProjectClaTemplateType | null => this.initActiveType());
  protected readonly templateName = computed((): string => this.initTemplateName());
  protected readonly pdfUrl = computed((): string | null => this.initPdfUrl());

  protected selectType(type: ProjectClaTemplateType): void {
    this.chosenType.set(type);
  }

  protected tabLabel(type: ProjectClaTemplateType): string {
    return type === 'icla' ? this.copy.iclaTab : this.copy.cclaTab;
  }

  protected downloadLabel(type: ProjectClaTemplateType): string {
    return type === 'icla' ? this.copy.downloadIcla : this.copy.downloadCcla;
  }

  protected onTypeKeydown(event: KeyboardEvent): void {
    const types = this.types();
    const current = types.indexOf(this.activeType() ?? types[0]);
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (current + 1) % types.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + types.length) % types.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = types.length - 1;
    if (next === null) return;

    event.preventDefault();
    this.selectType(types[next]);
    if (this.isBrowser) {
      document.getElementById(`project-cla-template-tab-${types[next]}`)?.focus();
    }
  }

  private initTypes(): ProjectClaTemplateType[] {
    const group = this.group();
    const types: ProjectClaTemplateType[] = [];
    if (group.iclaEnabled) types.push('icla');
    if (group.cclaEnabled) types.push('ccla');
    return types;
  }

  private initActiveType(): ProjectClaTemplateType | null {
    const types = this.types();
    const chosen = this.chosenType();
    return chosen && types.includes(chosen) ? chosen : (types[0] ?? null);
  }

  private initTemplateName(): string {
    const group = this.group();
    if (group.customTemplate) return this.copy.custom;
    return group.templateName || this.copy.unknownName;
  }

  private initPdfUrl(): string | null {
    const group = this.group();
    const type = this.activeType();
    if (type === 'icla') return group.iclaPdfUrl;
    if (type === 'ccla') return group.cclaPdfUrl;
    return null;
  }
}
