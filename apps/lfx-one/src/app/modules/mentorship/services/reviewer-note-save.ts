// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { inject } from '@angular/core';
import { MentorshipSavedNote } from '@lfx-one/shared/interfaces';
import { Observable } from 'rxjs';

import { ReviewerNoteStore } from './reviewer-note-store.service';

/**
 * What the admin and mentor reviewer-note saves share. Each side has its own route and toasts; which notes are saving, and
 * each note saved, is one state for both, in `ReviewerNoteStore`.
 */
export abstract class ReviewerNoteSave {
  protected readonly noteStore = inject(ReviewerNoteStore);

  /** Each note once saved, for the view on screen to write into its row, whichever view or side started the save. */
  public readonly saved$: Observable<MentorshipSavedNote> = this.noteStore.saved$;

  /** Whether the application's note is being saved; its dialog stays shut meanwhile, so it never opens on a stale note. */
  public isSaving(applicationId: string): boolean {
    return this.noteStore.isSaving(applicationId);
  }

  /** The version of the last save; a read takes it as it starts and hands it to `notesSavedSince` once answered. */
  public currentVersion(): number {
    return this.noteStore.currentVersion();
  }

  /**
   * The notes saved after `version`, by application id. A read that started before such a save may answer with
   * the note from before it, so these notes win over what the read returned.
   */
  public notesSavedSince(version: number): ReadonlyMap<string, string> {
    return this.noteStore.notesSavedSince(version);
  }

  /** Saves the note, already trimmed; an empty note clears it. Emits whether it was saved, after a toast says so. */
  public abstract save(applicationId: string, note: string): Observable<boolean>;
}
