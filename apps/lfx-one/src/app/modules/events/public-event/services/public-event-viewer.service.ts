// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { EVENT_REGISTER_DISCOUNT_CODE_PARAM, PUBLIC_EVENT_VIEWER_READ_TIMEOUT_MS } from '@lfx-one/shared/constants';
import {
  EventRegisterPageState,
  EventServiceDiscountCheckResult,
  EventServiceFormTicket,
  MyPassResponse,
  PublicEvent,
  PublicEventOffer,
  PublicEventTicket,
  PublicEventViewer,
} from '@lfx-one/shared/interfaces';
import { buildPublicEventOffer, findPublicEventCode, findPublicEventPricedTicket } from '@lfx-one/shared/utils';
import { EventsService } from '@services/events.service';
import { catchError, map, Observable, of, startWith, switchMap, throwError, timeout } from 'rxjs';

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

    return this.http.get<EventRegisterPageState>(`/api/events/${encodeURIComponent(event.slug)}/register/setup`).pipe(
      catchError((error) => this.hide('registration', error, null)),
      switchMap((registration) => {
        if (registration?.kind === 'registered') return this.ticket(event.slug, registration).pipe(map((ticket) => ({ ticket, offer: null })));
        // The register page applies a code only on a form that takes codes; anywhere else the discounted price would not happen.
        if (registration?.kind !== 'form' || registration.discountCodes !== true) return of({ ticket: null, offer: null });
        return this.offer(event, registration.form.tickets).pipe(map((offer) => ({ ticket: null, offer })));
      }),
      // One deadline for everything Register waits on, not one for each read in turn.
      timeout({ first: PUBLIC_EVENT_VIEWER_READ_TIMEOUT_MS }),
      catchError((error) => this.hide('signed-in details', error, { ticket: null, offer: null }))
    );
  }

  private offer(event: PublicEvent, tickets: EventServiceFormTicket[]): Observable<PublicEventOffer | null> {
    return this.eventsService.getMyCompanyCodes().pipe(
      map((list) => findPublicEventCode(list.codes, event)),
      catchError((error) => this.hide('company codes', error, null)),
      switchMap((code) => {
        if (!code) return of(null);
        return this.checkCode(event.slug, code.registerPath, findPublicEventPricedTicket(tickets)).pipe(
          map((check) => buildPublicEventOffer(code, check)),
          // Register does not wait for the price.
          startWith(buildPublicEventOffer(code, null))
        );
      })
    );
  }

  /** The register page's own discount check, so a price is shown only when the code applies to that ticket. The code goes in the body only. */
  private checkCode(slug: string, registerPath: string, ticket: EventServiceFormTicket | null): Observable<EventServiceDiscountCheckResult | null> {
    const code = new URLSearchParams(registerPath.slice(registerPath.indexOf('?'))).get(EVENT_REGISTER_DISCOUNT_CODE_PARAM)?.trim().toUpperCase();
    if (!ticket || !code) return of(null);
    return this.http
      .post<EventServiceDiscountCheckResult>(`/api/events/${encodeURIComponent(slug)}/register/discount-check`, {
        registrationTypeId: ticket.registration_type_id,
        admissionItemId: ticket.admission_item_id,
        discountCode: code,
      })
      .pipe(catchError((error) => this.hide('discount check', error, null)));
  }

  /**
   * Leaves a piece out. 403 and 404 are the expected "not offered"; anything else is logged by status only, since a codes answer carries codes.
   */
  private hide<T>(read: string, error: HttpErrorResponse, empty: T): Observable<T> {
    if (error.status !== 403 && error.status !== 404) console.error(`Public event ${read} could not be read`, error.status);
    return of(empty);
  }

  private ticket(slug: string, registration: Extract<EventRegisterPageState, { kind: 'registered' }>): Observable<PublicEventTicket> {
    const details = {
      ticketName: registration.ticketName,
      canCancel: !!registration.canCancel,
      registerOthers: !!registration.registerOthers,
    };
    // The slug route does not know an event ID, which this page can also be opened on; the by-event route does.
    return this.eventsService.getMyPass(slug).pipe(
      map((pass) => ({ pass, byEventId: false })),
      catchError((error: HttpErrorResponse) =>
        error.status === 404 ? this.eventsService.getMyPass(null, slug).pipe(map((pass) => ({ pass, byEventId: true }))) : throwError(() => error)
      ),
      catchError((error) => this.hide<{ pass: MyPassResponse | null; byEventId: boolean }>('wallet pass', error, { pass: null, byEventId: false })),
      map(({ pass, byEventId }) => ({
        ...details,
        appleWallet: !!pass?.passUrls.apple,
        googleWallet: !!pass?.passUrls.google,
        ...(byEventId ? { passByEventId: true } : {}),
      })),
      // Manage and Cancel do not wait for the wallet read.
      startWith({ ...details, appleWallet: false, googleWallet: false })
    );
  }
}
