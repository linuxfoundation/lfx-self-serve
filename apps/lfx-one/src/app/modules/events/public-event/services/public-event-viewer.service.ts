// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { PUBLIC_EVENT_VIEWER_READ_TIMEOUT_MS } from '@lfx-one/shared/constants';
import { EventRegisterPageState, MyPassResponse, PublicEvent, PublicEventTicket, PublicEventViewer } from '@lfx-one/shared/interfaces';
import { buildPublicEventOffer } from '@lfx-one/shared/utils';
import { EventsService } from '@services/events.service';
import { catchError, forkJoin, map, Observable, of, switchMap, throwError, timeout } from 'rxjs';

/**
 * The signed-in visitor's own reads for the public event page (#7939). Each read is gated by its own flag in the BFF, and a read that does not
 * answer leaves its part of the page out.
 */
@Injectable({ providedIn: 'root' })
export class PublicEventViewerService {
  private readonly http = inject(HttpClient);
  private readonly eventsService = inject(EventsService);

  public load(event: PublicEvent): Observable<PublicEventViewer> {
    // An event registered on Cvent has no LFX registration to read, and its Register link takes no code.
    if (event.registration_url) return of({ ticket: null, offer: null });

    return forkJoin({
      registration: this.http.get<EventRegisterPageState>(`/api/events/${encodeURIComponent(event.slug)}/register/setup`).pipe(
        timeout(PUBLIC_EVENT_VIEWER_READ_TIMEOUT_MS),
        catchError((error) => this.hide('registration', error, null))
      ),
      codes: this.eventsService.getMyCompanyCodes().pipe(
        timeout(PUBLIC_EVENT_VIEWER_READ_TIMEOUT_MS),
        map((list) => list.codes),
        catchError((error) => this.hide('company codes', error, []))
      ),
    }).pipe(
      switchMap(({ registration, codes }) => {
        if (registration?.kind === 'registered') return this.ticket(event.slug, registration).pipe(map((ticket) => ({ ticket, offer: null })));
        // The register page applies a code only on a form that takes codes; anywhere else the discounted price would not happen.
        const takesCodes = registration?.kind === 'form' && registration.discountCodes === true;
        return of({ ticket: null, offer: takesCodes ? buildPublicEventOffer(codes, event) : null });
      })
    );
  }

  /**
   * Leaves a piece out. 403 and 404 are the expected "not offered"; anything else is logged by status only, since a codes answer carries codes.
   */
  private hide<T>(read: string, error: HttpErrorResponse, empty: T): Observable<T> {
    if (error.status !== 403 && error.status !== 404) console.error(`Public event ${read} could not be read`, error.status);
    return of(empty);
  }

  private ticket(slug: string, registration: Extract<EventRegisterPageState, { kind: 'registered' }>): Observable<PublicEventTicket> {
    // The slug route does not know an event ID, which this page can also be opened on; the by-event route does.
    return this.eventsService.getMyPass(slug).pipe(
      map((pass) => ({ pass, byEventId: false })),
      catchError((error: HttpErrorResponse) =>
        error.status === 404 ? this.eventsService.getMyPass(null, slug).pipe(map((pass) => ({ pass, byEventId: true }))) : throwError(() => error)
      ),
      catchError((error) => this.hide<{ pass: MyPassResponse | null; byEventId: boolean }>('wallet pass', error, { pass: null, byEventId: false })),
      map(({ pass, byEventId }) => ({
        ticketName: registration.ticketName,
        canCancel: !!registration.canCancel,
        registerOthers: !!registration.registerOthers,
        appleWallet: !!pass?.passUrls.apple,
        googleWallet: !!pass?.passUrls.google,
        ...(byEventId ? { passByEventId: true } : {}),
      }))
    );
  }
}
