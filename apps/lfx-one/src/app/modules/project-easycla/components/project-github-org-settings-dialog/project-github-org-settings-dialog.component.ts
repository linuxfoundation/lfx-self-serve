// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { PROJECT_GITHUB_REPO_COPY } from '@lfx-one/shared/constants';
import type { ProjectGithubOrganizationConfig, ProjectGithubOrgSettingsDialogData } from '@lfx-one/shared/interfaces';
import { ButtonComponent } from '@components/button/button.component';
import { CheckboxComponent } from '@components/checkbox/checkbox.component';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { map } from 'rxjs';

export function projectGithubOrgSettingsDialogConfig(data: ProjectGithubOrgSettingsDialogData): DynamicDialogConfig<ProjectGithubOrgSettingsDialogData> {
  return {
    header: data.header ?? PROJECT_GITHUB_REPO_COPY.settingsTitle,
    modal: true,
    closable: true,
    width: '32rem',
    style: { maxWidth: '90vw' },
    data,
  };
}

@Component({
  selector: 'lfx-project-github-org-settings-dialog',
  imports: [ButtonComponent, CheckboxComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-github-org-settings-dialog.component.html',
})
export class ProjectGithubOrgSettingsDialogComponent {
  private readonly dialogConfig = inject<DynamicDialogConfig<ProjectGithubOrgSettingsDialogData>>(DynamicDialogConfig);
  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly copy = PROJECT_GITHUB_REPO_COPY;
  protected readonly organizationName = this.dialogConfig.data?.organizationName ?? '';
  protected readonly host = this.dialogConfig.data?.host ?? 'github.com';
  private readonly initial: ProjectGithubOrganizationConfig = this.dialogConfig.data?.config ?? { autoEnabled: false, branchProtectionEnabled: false };

  protected readonly form = new FormGroup({
    autoEnabled: new FormControl(this.initial.autoEnabled, { nonNullable: true }),
    branchProtectionEnabled: new FormControl(this.initial.branchProtectionEnabled, { nonNullable: true }),
  });
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly changed = toSignal(
    this.form.valueChanges.pipe(
      map(
        () =>
          this.form.controls.autoEnabled.value !== this.initial.autoEnabled ||
          this.form.controls.branchProtectionEnabled.value !== this.initial.branchProtectionEnabled
      )
    ),
    { initialValue: false }
  );

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.save();
  }

  protected save(): void {
    const save = this.dialogConfig.data?.save;
    if (!save || !this.changed() || this.saving()) return;
    this.setSaving(true);
    this.error.set('');
    save(this.form.getRawValue())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.dialogRef.close(true),
        error: () => {
          this.setSaving(false);
          this.error.set(this.dialogConfig.data?.saveFailed ?? this.copy.saveFailed);
        },
      });
  }

  protected cancel(): void {
    if (this.saving()) return;
    this.dialogRef.close(false);
  }

  private setSaving(saving: boolean): void {
    this.saving.set(saving);
    this.dialogConfig.closable = !saving;
    this.dialogConfig.closeOnEscape = !saving;
  }
}
