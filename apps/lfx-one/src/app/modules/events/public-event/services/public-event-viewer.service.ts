// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { EventRegisterPageState, PublicEvent, PublicEventTicket, PublicEventViewer } from '@lfx-one/shared/interfaces';
import { buildPublicEventOffer } from '@lfx-one/shared/utils';
import { EventsService } from '@services/events.service';
import { catchError, forkJoin, map, Observable, of, switchMap } from 'rxjs';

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
      registration: this.http.get<EventRegisterPageState>(`/api/events/${encodeURIComponent(event.slug)}/register/setup`).pipe(catchError(() => of(null))),
      codes: this.eventsService.getMyCompanyCodes().pipe(
        map((list) => list.codes),
        catchError(() => of([]))
      ),
    }).pipe(
      switchMap(({ registration, codes }) => {
        if (registration?.kind !== 'registered') return of({ ticket: null, offer: buildPublicEventOffer(codes, event) });
        return this.ticket(event.slug, registration).pipe(map((ticket) => ({ ticket, offer: null })));
      })
    );
  }

  private ticket(slug: string, registration: Extract<EventRegisterPageState, { kind: 'registered' }>): Observable<PublicEventTicket> {
    return this.eventsService.getMyPass(slug).pipe(
      map((pass) => pass.passUrls),
      catchError(() => of({ apple: null, google: null })),
      map((urls) => ({
        ticketName: registration.ticketName,
        canCancel: !!registration.canCancel,
        registerOthers: !!registration.registerOthers,
        appleWallet: !!urls.apple,
        googleWallet: !!urls.google,
      }))
    );
  }
}
