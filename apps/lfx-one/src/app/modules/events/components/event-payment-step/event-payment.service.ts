// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { EventCheckoutRequest, EventCheckoutResponse, EventCheckoutStatusResponse } from '@lfx-one/shared/interfaces';
import { Observable } from 'rxjs';

/** Starts a Stripe test-mode checkout for a paid ticket (#7025). The price is never sent: the server reads it. */
@Injectable({
  providedIn: 'root',
})
export class EventPaymentService {
  private readonly http = inject(HttpClient);

  public createCheckout(slug: string, request: EventCheckoutRequest): Observable<EventCheckoutResponse> {
    return this.http.post<EventCheckoutResponse>(`/api/events/${encodeURIComponent(slug)}/checkout`, request);
  }

  public getCheckoutStatus(slug: string, sessionId: string): Observable<EventCheckoutStatusResponse> {
    return this.http.get<EventCheckoutStatusResponse>(`/api/events/${encodeURIComponent(slug)}/checkout/${encodeURIComponent(sessionId)}`);
  }
}
