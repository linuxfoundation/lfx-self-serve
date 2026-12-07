// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { PAST_MEETING_ARTIFACT_COPY } from '@lfx-one/shared/constants';
import { MeetingArtifactDeleteDialogData, PastMeetingArtifactKind } from '@lfx-one/shared/interfaces';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { map, Observable, take } from 'rxjs';

import { MeetingArtifactDeleteModalComponent } from '../components/meeting-artifact-delete-modal/meeting-artifact-delete-modal.component';

/** Asks an organizer to confirm deleting a past meeting's recording, transcript or AI summary, and runs it. */
@Injectable({ providedIn: 'root' })
export class MeetingArtifactDeleteService {
  private readonly modal = inject(UiModalService);
  private readonly toast = inject(UiToastService);

  /** Emits once whether the artifact was deleted. The AI summary needs its uid. */
  public delete(pastMeetingId: string, kind: PastMeetingArtifactKind, summaryUid: string | null = null): Observable<boolean> {
    const ref = this.modal.open<boolean, MeetingArtifactDeleteDialogData, MeetingArtifactDeleteModalComponent>(
      MeetingArtifactDeleteModalComponent,
      { data: { pastMeetingId, kind, summaryUid }, role: 'alertdialog', autoFocus: '[data-autofocus] button' },
      { closePredicate: (_result, _config, dialog) => !(dialog instanceof MeetingArtifactDeleteModalComponent && dialog.busy()) }
    );
    return ref.closed.pipe(
      take(1),
      map((done) => {
        if (done) this.toast.show({ variant: 'dark', message: `${PAST_MEETING_ARTIFACT_COPY[kind].title} deleted` });
        return !!done;
      })
    );
  }
}
