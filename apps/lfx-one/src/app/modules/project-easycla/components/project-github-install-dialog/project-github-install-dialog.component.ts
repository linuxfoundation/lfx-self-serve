// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { Component, inject } from '@angular/core';
import { PROJECT_GITHUB_ORG_COPY } from '@lfx-one/shared/constants';
import type { ProjectGithubInstallInstructionsInput } from '@lfx-one/shared/interfaces';
import { buildGithubInstallInstructions } from '@lfx-one/shared/utils';
import { ButtonComponent } from '@components/button/button.component';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';

export function projectGithubInstallDialogConfig(data: ProjectGithubInstallInstructionsInput): DynamicDialogConfig<ProjectGithubInstallInstructionsInput> {
  return {
    header: PROJECT_GITHUB_ORG_COPY.dialogTitle,
    modal: true,
    closable: true,
    width: '32rem',
    style: { maxWidth: '90vw' },
    data,
  };
}

@Component({
  selector: 'lfx-project-github-install-dialog',
  imports: [ButtonComponent],
  templateUrl: './project-github-install-dialog.component.html',
})
export class ProjectGithubInstallDialogComponent {
  private readonly dialogConfig = inject<DynamicDialogConfig<ProjectGithubInstallInstructionsInput>>(DynamicDialogConfig);
  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly clipboard = inject(Clipboard);
  private readonly messageService = inject(MessageService);

  protected readonly copy = PROJECT_GITHUB_ORG_COPY;
  protected readonly organizationName = this.dialogConfig.data?.organizationName ?? '';
  protected readonly appUrl = this.dialogConfig.data?.appUrl ?? '';
  protected readonly installLabel = `${this.copy.install} ${this.copy.opensInNewTab}`;
  private readonly instructions = buildGithubInstallInstructions({
    organizationName: this.organizationName,
    projectName: this.dialogConfig.data?.projectName ?? '',
    appUrl: this.appUrl,
  });

  protected copyInstructions(): void {
    if (this.clipboard.copy(this.instructions)) {
      this.messageService.add({ severity: 'success', summary: this.copy.copyInstructions, detail: this.copy.copied });
    } else {
      this.messageService.add({ severity: 'error', summary: this.copy.copyInstructions, detail: this.copy.copyFailed });
    }
  }

  protected close(): void {
    this.dialogRef.close();
  }
}
