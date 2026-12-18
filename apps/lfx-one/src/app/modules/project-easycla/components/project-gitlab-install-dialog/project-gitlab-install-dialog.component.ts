// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { Component, inject } from '@angular/core';
import { PROJECT_GITLAB_GROUP_COPY } from '@lfx-one/shared/constants';
import type { ProjectGitlabInstallInstructionsInput } from '@lfx-one/shared/interfaces';
import { buildGitlabInstallInstructions } from '@lfx-one/shared/utils';
import { ButtonComponent } from '@components/button/button.component';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';

export function projectGitlabInstallDialogConfig(data: ProjectGitlabInstallInstructionsInput): DynamicDialogConfig<ProjectGitlabInstallInstructionsInput> {
  return {
    header: PROJECT_GITLAB_GROUP_COPY.dialogTitle,
    modal: true,
    closable: true,
    width: '32rem',
    style: { maxWidth: '90vw' },
    data,
  };
}

@Component({
  selector: 'lfx-project-gitlab-install-dialog',
  imports: [ButtonComponent],
  templateUrl: './project-gitlab-install-dialog.component.html',
})
export class ProjectGitlabInstallDialogComponent {
  private readonly dialogConfig = inject<DynamicDialogConfig<ProjectGitlabInstallInstructionsInput>>(DynamicDialogConfig);
  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly clipboard = inject(Clipboard);
  private readonly messageService = inject(MessageService);

  protected readonly copy = PROJECT_GITLAB_GROUP_COPY;
  protected readonly fullPath = this.dialogConfig.data?.fullPath ?? '';
  protected readonly installUrl = this.dialogConfig.data?.installUrl ?? null;
  protected readonly installLabel = `${this.copy.install} ${this.copy.opensInNewTab}`;
  private readonly instructions = buildGitlabInstallInstructions({
    fullPath: this.fullPath,
    projectName: this.dialogConfig.data?.projectName ?? '',
    installUrl: this.installUrl,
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
