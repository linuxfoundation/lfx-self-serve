// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, PLATFORM_ID, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { MentorshipTaskFileOpened, MentorshipTaskFilePageRead, MentorshipTaskFilePageState } from '@lfx-one/shared/interfaces';
import { isUuid } from '@lfx-one/shared/utils';
import { catchError, combineLatest, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';

import { MentorshipTaskFileService } from '../services/mentorship-task-file.service';

/**
 * Landing page for the file links in the admin mentee export (lfx-mentorship#530): `/mentorship/files/:taskId`.
 *
 * It is an ordinary protected page, so a signed-out reader is sent to sign in and comes back here, which the file's API
 * route cannot do. In the browser it opens the task's file through that route, which applies the access check that
 * View and Download use: a Program Admin or approved mentor of the program gets the file, anyone else the forbidden
 * state. Like View, a PDF or text file replaces the page at a `blob:` URL; should the browser download it instead, the
 * page stays and offers Download, which saves it under its own name. Any other file is downloaded, and Download again
 * fetches it once more. A 401 (the session ended after the page loaded) offers Sign in again, which
 * returns here, since retrying the read cannot sign the reader back in; an answer with no file shows the error state.
 */
@Component({
  selector: 'lfx-mentorship-task-file',
  imports: [EmptyStateComponent],
  templateUrl: './task-file.component.html',
})
export class TaskFileComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly taskFileService = inject(MentorshipTaskFileService);
  private readonly platformId = inject(PLATFORM_ID);

  protected readonly mentorshipRoute = ['/mentorship'];

  /** Bumped by Download again and Try again, so the file is fetched once more. */
  private readonly downloadRun = signal(0);

  /** The browser's download; on the server it stays `downloading`, since the server's read has no session cookie. */
  private readonly download: Signal<MentorshipTaskFilePageRead> = this.initDownload();
  protected readonly state = computed(() => this.download().state);
  protected readonly fileName = computed(() => this.download().fileName);
  /** Signs in again and comes back to this page; `/login` checks `returnTo` stays on this app. */
  protected readonly signInUrl = computed(() => (this.state() === 'signed-out' ? `/login?returnTo=${encodeURIComponent(this.router.url)}` : ''));

  protected onDownloadAgain(): void {
    this.downloadRun.update((run) => run + 1);
  }

  /** Saves a file the tab did not show; a failure is toasted. */
  protected onDownloadFile(): void {
    const taskId = this.route.snapshot.paramMap.get('taskId')?.trim() ?? '';
    if (isUuid(taskId)) this.taskFileService.download(taskId);
  }

  private initDownload(): Signal<MentorshipTaskFilePageRead> {
    const downloading: MentorshipTaskFilePageRead = { state: 'downloading', fileName: '' };
    if (!isPlatformBrowser(this.platformId)) return signal(downloading).asReadonly();

    const taskId$ = this.route.paramMap.pipe(
      map((params) => params.get('taskId')?.trim() ?? ''),
      distinctUntilChanged()
    );
    return toSignal(
      combineLatest([taskId$, toObservable(this.downloadRun)]).pipe(
        switchMap(([taskId]) =>
          isUuid(taskId)
            ? this.taskFileService.openFile(taskId).pipe(
                map((file) => this.readOf(file)),
                catchError((error: unknown) => of<MentorshipTaskFilePageRead>({ state: this.stateForError(error), fileName: '' })),
                startWith(downloading)
              )
            : of<MentorshipTaskFilePageRead>({ state: 'not-found', fileName: '' })
        )
      ),
      { initialValue: downloading }
    );
  }

  private readOf(file: MentorshipTaskFileOpened | null): MentorshipTaskFilePageRead {
    if (!file) return { state: 'error', fileName: '' };
    return { state: file.shown ? 'opened' : 'downloaded', fileName: file.fileName };
  }

  private stateForError(error: unknown): MentorshipTaskFilePageState {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    switch (status) {
      case 401:
        return 'signed-out';
      case 403:
        return 'forbidden';
      // A task that does not exist, or has no file any more.
      case 404:
        return 'not-found';
      default:
        return 'error';
    }
  }
}
