// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { PAST_MEETING_ARTIFACT_COPY } from '@lfx-one/shared/constants';
import { MeetingArtifactDeleteDialogData, PastMeetingArtifactKind } from '@lfx-one/shared/interfaces';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';

import { MeetingArtifactDeleteModalComponent } from '../components/meeting-artifact-delete-modal/meeting-artifact-delete-modal.component';

/** Asks an organizer to confirm deleting a past meeting's recording, transcript or AI summary, and runs it. */
@Injectable({ providedIn: 'root' })
export class MeetingArtifactDeleteService {
  private readonly modal = inject(UiModalService);
  private readonly toast = inject(UiToastService);

  /**
   * Confirms, then deletes. The AI summary needs its uid.
   * @param onDeleted runs once the delete succeeds, even if the caller's view is gone by then, so keep it to state that outlives the view
   */
  public delete(pastMeetingId: string, kind: PastMeetingArtifactKind, summaryUid: string | null, onDeleted: () => void): void {
    const data: MeetingArtifactDeleteDialogData = {
      pastMeetingId,
      kind,
      summaryUid,
      onDeleted: () => {
        this.toast.show({ variant: 'dark', message: `${PAST_MEETING_ARTIFACT_COPY[kind].title} deleted` });
        onDeleted();
      },
    };
    this.modal.open<boolean, MeetingArtifactDeleteDialogData, MeetingArtifactDeleteModalComponent>(
      MeetingArtifactDeleteModalComponent,
      { data, role: 'alertdialog', autoFocus: '[data-autofocus] button' },
      { closePredicate: (_result, _config, dialog) => !(dialog instanceof MeetingArtifactDeleteModalComponent && dialog.busy()) }
    );
  }
}
