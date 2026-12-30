// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Injectable } from '@angular/core';
import { MentorshipSavedNote, MentorshipVersionedNote } from '@lfx-one/shared/interfaces';
import { defer, finalize, Observable, Subject, tap } from 'rxjs';

/**
 * Which reviewer notes are saving, and each note saved, for the admin and mentor saves together: an application has one
 * note, whichever side writes it, and someone who is both may switch sides while a save is in flight.
 *
 * Kept in a root service rather than in a page: a mentee's name opens Mentee details and a tab switch destroys the tab, so
 * a save can outlive the view that started it and settle in another. Each saved note is kept with a version, so a read that
 * started before a save can lay it over its answer.
 */
@Injectable({ providedIn: 'root' })
export class ReviewerNoteStore {
  private readonly savingIds = new Set<string>();
  private readonly savedNotes = new Subject<MentorshipSavedNote>();
  /**
   * The last note saved for each application, with the version it was saved at. Never pruned: a save overwrites its
   * application's entry, so this holds at most one entry per application the user saved a note on this session.
   */
  private readonly latestSaved = new Map<string, MentorshipVersionedNote>();
  private savedVersion = 0;

  public readonly saved$: Observable<MentorshipSavedNote> = this.savedNotes.asObservable();

  public isSaving(applicationId: string): boolean {
    return this.savingIds.has(applicationId);
  }

  public currentVersion(): number {
    return this.savedVersion;
  }

  public notesSavedSince(version: number): ReadonlyMap<string, string> {
    const notes = new Map<string, string>();
    this.latestSaved.forEach((saved, applicationId) => {
      if (saved.version > version) notes.set(applicationId, saved.note);
    });
    return notes;
  }

  /** Runs a note write, marking the application as saving until it settles and recording the note once it is saved. */
  public track(applicationId: string, note: string, write: () => Observable<void>): Observable<void> {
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
