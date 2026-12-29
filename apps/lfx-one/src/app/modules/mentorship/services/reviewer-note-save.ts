// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MentorshipAdminSavedNote, MentorshipAdminVersionedNote } from '@lfx-one/shared/interfaces';
import { defer, finalize, Observable, Subject, tap } from 'rxjs';

/**
 * What the admin and mentor reviewer-note saves share: which notes are saving, and each note saved.
 *
 * They live in the root services rather than in a page: a mentee's name opens Mentee details and a tab switch destroys the
 * tab, so a save can outlive the view that started it and settle in another. Each saved note is kept with a version, so a
 * read that started before a save can lay it over its answer.
 */
export abstract class ReviewerNoteSave {
  private readonly savingIds = new Set<string>();
  private readonly savedNotes = new Subject<MentorshipAdminSavedNote>();
  /**
   * The last note saved for each application, with the version it was saved at. Never pruned: a save overwrites its
   * application's entry, so this holds at most one entry per application the user saved a note on this session.
   */
  private readonly latestSaved = new Map<string, MentorshipAdminVersionedNote>();
  private savedVersion = 0;

  /** Each note once saved, for the view on screen to write into its row, whichever view started the save. */
  public readonly saved$: Observable<MentorshipAdminSavedNote> = this.savedNotes.asObservable();

  /** Whether the application's note is being saved; its dialog stays shut meanwhile, so it never opens on a stale note. */
  public isSaving(applicationId: string): boolean {
    return this.savingIds.has(applicationId);
  }

  /** The version of the last save; a read takes it as it starts and hands it to `notesSavedSince` once answered. */
  public currentVersion(): number {
    return this.savedVersion;
  }

  /**
   * The notes saved after `version`, by application id. A read that started before such a save may answer with
   * the note from before it, so these notes win over what the read returned.
   */
  public notesSavedSince(version: number): ReadonlyMap<string, string> {
    const notes = new Map<string, string>();
    this.latestSaved.forEach((saved, applicationId) => {
      if (saved.version > version) notes.set(applicationId, saved.note);
    });
    return notes;
  }

  /** Saves the note, already trimmed; an empty note clears it. Emits whether it was saved, after a toast says so. */
  public abstract save(applicationId: string, note: string): Observable<boolean>;

  /** Runs a note write, marking the application as saving until it settles and recording the note once it is saved. */
  protected track(applicationId: string, note: string, write: () => Observable<void>): Observable<void> {
    return defer(() => {
      this.savingIds.add(applicationId);
      return write();
    }).pipe(
      tap(() => {
        this.savedVersion += 1;
        this.latestSaved.set(applicationId, { note, version: this.savedVersion });
        this.savedNotes.next({ applicationId, note });
      }),
      finalize(() => this.savingIds.delete(applicationId))
    );
  }
}
