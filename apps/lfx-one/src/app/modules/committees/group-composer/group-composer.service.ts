// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, signal } from '@angular/core';
import type { ProjectContext } from '@lfx-one/shared/interfaces';
import { LensService } from '@services/lens.service';

/** Open state of the Create Group composer; `GroupComposerComponent`, deferred in `app.component.html`, renders it. */
@Injectable({ providedIn: 'root' })
export class GroupComposerService {
  private readonly lensService = inject(LensService);

  private readonly _project = signal<ProjectContext | null>(null);
  /** Project the new group belongs to; `null` while closed. */
  public readonly project = this._project.asReadonly();
  public readonly isOpen = computed(() => this._project() !== null);

  public open(project: ProjectContext): void {
    this._project.set(project);
  }

  public close(): void {
    this._project.set(null);
    // The picker's lens override ends with a navigation, and this flow never navigates.
    this.lensService.clearContextLens();
  }
}
