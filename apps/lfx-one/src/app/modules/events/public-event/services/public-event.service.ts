// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { PublicEvent } from '@lfx-one/shared/interfaces';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class PublicEventService {
  private readonly http = inject(HttpClient);

  // 404 for a slug the event service does not serve (or while the page's flag is off for this visitor), 503 when it cannot be read.
  public getPublicEvent(slug: string): Observable<PublicEvent> {
    return this.http.get<PublicEvent>(`/public/api/events/${encodeURIComponent(slug)}`);
  }
}
