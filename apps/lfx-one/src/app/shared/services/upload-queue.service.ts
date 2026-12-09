// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Injectable } from '@angular/core';
import { UPLOAD_CALLER_MAX_BYTES } from '@lfx-one/shared/constants';
import { Observable, Subscription } from 'rxjs';

/**
 * Starts file uploads only while their bytes fit within `UPLOAD_CALLER_MAX_BYTES`, the share of the
 * upload budget the server gives one user, so a batch of large files uploads in turn instead of being
 * refused. Uploads wait in the order they were scheduled, and one always runs when nothing else is
 * sending.
 */
@Injectable({ providedIn: 'root' })
export class UploadQueueService {
  private inFlightBytes = 0;
  private readonly waiting: { start: () => void; bytes: number }[] = [];

  /** Subscribes to `upload` once `bytes` fit alongside the uploads already sending, and frees them when it settles or is cancelled. */
  public schedule<T>(bytes: number, upload: () => Observable<T>): Observable<T> {
    return new Observable<T>((subscriber) => {
      let state: 'waiting' | 'running' | 'done' = 'waiting';
      let running: Subscription | undefined;
      const release = (): void => {
        if (state !== 'running') return;
        state = 'done';
        this.inFlightBytes -= bytes;
        this.drain();
      };
      const entry = {
        bytes,
        start: (): void => {
          state = 'running';
          this.inFlightBytes += bytes;
          running = upload().subscribe({
            next: (value) => subscriber.next(value),
            error: (error: unknown) => {
              release();
              subscriber.error(error);
            },
            complete: () => {
              release();
              subscriber.complete();
            },
          });
        },
      };

      this.waiting.push(entry);
      this.drain();

      return () => {
        if (state === 'waiting') {
          state = 'done';
          this.waiting.splice(this.waiting.indexOf(entry), 1);
          this.drain();
          return;
        }
        running?.unsubscribe();
        release();
      };
    });
  }

  private drain(): void {
    while (this.waiting.length > 0 && (this.inFlightBytes === 0 || this.inFlightBytes + this.waiting[0].bytes <= UPLOAD_CALLER_MAX_BYTES)) {
      this.waiting.shift()?.start();
    }
  }
}
