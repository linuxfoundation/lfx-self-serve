// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { Overlay } from '@angular/cdk/overlay';
import { inject, Injectable } from '@angular/core';
import { CreateArtifactDialogComponent } from '@components/create-artifact-dialog/create-artifact-dialog.component';
import { CreatableArtifactType, CreateArtifactDialogData } from '@lfx-one/shared/interfaces';
import { UiModalService } from '@shared/uikit/modal/modal.service';

/**
 * Opens the Create dialog, so any surface can start a create flow without its own dialog host.
 * @description With a type, the dialog opens on the target step for it (a page's own Create CTA); without one, it opens on the type
 * step (the sidebar's Create button). It sits near the top of the window, with the same space above and below it, so a growing
 * tree pushes it down rather than re-centring it.
 */
@Injectable({ providedIn: 'root' })
export class CreateArtifactDialogService {
  private readonly modal = inject(UiModalService);
  private readonly overlay = inject(Overlay);

  public open(type?: CreatableArtifactType): DialogRef<boolean, CreateArtifactDialogComponent> {
    return this.modal.open<boolean, CreateArtifactDialogData, CreateArtifactDialogComponent>(
      CreateArtifactDialogComponent,
      { data: { type } },
      { positionStrategy: this.overlay.position().global().top('max(16px, 8vh)').centerHorizontally() }
    );
  }
}
