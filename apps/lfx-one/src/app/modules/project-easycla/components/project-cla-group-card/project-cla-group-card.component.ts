// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PROJECT_CLA_GROUP_CARD_COPY } from '@lfx-one/shared/constants';
import type { ProjectClaGroup } from '@lfx-one/shared/interfaces';

import { TagComponent } from '@components/tag/tag.component';

@Component({
  selector: 'lfx-project-cla-group-card',
  imports: [TagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-cla-group-card.component.html',
  host: { class: 'block h-full' },
})
export class ProjectClaGroupCardComponent {
  public readonly group = input.required<ProjectClaGroup>();

  protected readonly copy = PROJECT_CLA_GROUP_CARD_COPY;

  protected readonly projectsLabel = computed((): string => this.countLabel(this.group().projects.length, this.copy.projectCovered, this.copy.projectsCovered));
  protected readonly repositoriesLabel = computed((): string => this.countLabel(this.group().repositoriesCount, this.copy.repository, this.copy.repositories));
  protected readonly signaturesLabel = computed((): string => this.countLabel(this.group().totalSignatures, this.copy.signature, this.copy.signatures));

  private countLabel(count: number, singular: string, plural: string): string {
    return count === 1 ? singular : plural;
  }
}
