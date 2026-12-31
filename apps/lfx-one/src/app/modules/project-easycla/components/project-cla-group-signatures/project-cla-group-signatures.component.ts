// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { PROJECT_CLA_SIGNATURE_TYPE_COPY, PROJECT_CLA_SIGNATURE_TYPE_OPTIONS } from '@lfx-one/shared/constants';
import type { ProjectClaSignatureType } from '@lfx-one/shared/interfaces';
import { SelectButtonComponent } from '@components/select-button/select-button.component';

import { ProjectCclaSignaturesComponent } from '../project-ccla-signatures/project-ccla-signatures.component';
import { ProjectIclaSignaturesComponent } from '../project-icla-signatures/project-icla-signatures.component';

@Component({
  selector: 'lfx-project-cla-group-signatures',
  imports: [ProjectCclaSignaturesComponent, ProjectIclaSignaturesComponent, SelectButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-cla-group-signatures.component.html',
})
export class ProjectClaGroupSignaturesComponent {
  public readonly projectUid = input.required<string>();
  public readonly claGroupId = input.required<string>();
  public readonly iclaEnabled = input.required<boolean>();
  public readonly cclaEnabled = input.required<boolean>();
  public readonly isLfStaff = input.required<boolean>();

  protected readonly copy = PROJECT_CLA_SIGNATURE_TYPE_COPY;
  protected readonly typeOptions = PROJECT_CLA_SIGNATURE_TYPE_OPTIONS;
  protected readonly typeForm = new FormGroup({ type: new FormControl<ProjectClaSignatureType>('icla', { nonNullable: true }) });

  private readonly chosenType = toSignal(this.typeForm.controls.type.valueChanges, { initialValue: this.typeForm.controls.type.value });

  protected readonly showSwitch = computed((): boolean => this.iclaEnabled() && this.cclaEnabled());
  protected readonly shownType: Signal<ProjectClaSignatureType> = this.initShownType();

  private initShownType(): Signal<ProjectClaSignatureType> {
    return computed((): ProjectClaSignatureType => {
      if (this.showSwitch()) return this.chosenType() ?? 'icla';
      return this.cclaEnabled() ? 'ccla' : 'icla';
    });
  }
}
