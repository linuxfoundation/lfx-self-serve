// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { Params } from '@angular/router';
import { PROJECT_CLA_CREATE_COPY, PROJECT_CLA_WIZARD_ROUTE } from '@lfx-one/shared/constants';
import type { ProjectClaCreateState } from '@lfx-one/shared/interfaces';

import { ButtonComponent } from '@components/button/button.component';

@Component({
  selector: 'lfx-project-cla-create-entry',
  imports: [ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-cla-create-entry.component.html',
  host: { class: 'contents' },
})
export class ProjectClaCreateEntryComponent {
  public readonly create = input.required<ProjectClaCreateState>();
  public readonly label = input.required<string>();
  public readonly place = input.required<string>();
  public readonly projectQueryParams = input.required<Params>();

  protected readonly copy = PROJECT_CLA_CREATE_COPY;
  protected readonly wizardRoute = PROJECT_CLA_WIZARD_ROUTE;
}
