// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, PLATFORM_ID, signal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { QrCodeComponent } from '@app/shared/components/qr-code/qr-code.component';
import { EventsService } from '@app/shared/services/events.service';
import { UiButtonComponent } from '@app/shared/uikit/button/button.component';
import { UiDrawerService } from '@app/shared/uikit/drawer/drawer.service';
import { WalletPassDrawerData } from '@lfx-one/shared/interfaces';
import { maskConfirmationNumber } from '@lfx-one/shared/utils';
import { catchError, filter, map, of, switchMap, throwError } from 'rxjs';

import { WalletPassDrawerComponent } from '../../../my-events-dashboard/components/wallet-pass-drawer/wallet-pass-drawer.component';

/** "You're registered" in the event look (#8130): the ticket, its confirmation number mostly hidden, the wallet button, then what else to do. */
@Component({
  selector: 'lfx-event-register-success',
  imports: [QrCodeComponent, UiButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './register-success.component.html',
  host: { class: 'block' },
})
export class RegisterSuccessComponent {
  private readonly eventsService = inject(EventsService);
  private readonly drawerService = inject(UiDrawerService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  public readonly slug = input.required<string>();
  public readonly eventName = input('');
  public readonly dates = input('');
  public readonly ticketName = input('');
  /** The event's colour, already checked for white text; null keeps the default. */
  public readonly color = input<string | null>(null);
  public readonly confirmationNumber = input<string | null>(null);
  public readonly headingTestId = input('');

  protected readonly revealed = signal(false);
  protected readonly shownNumber = computed(() => {
    const number = this.confirmationNumber() ?? '';
    return this.revealed() ? number : maskConfirmationNumber(number);
  });
  /** How to open the pass drawer, once a wallet pass is there to offer; the server decides that (`event-wallet-pass`). */
  private readonly pass: Signal<WalletPassDrawerData | null> = this.initPass();
  protected readonly hasWallet = computed(() => !!this.pass());

  protected openPass(): void {
    const data = this.pass();
    if (data) this.drawerService.open<void, WalletPassDrawerData>(WalletPassDrawerComponent, { width: 480, describedBy: true, data });
  }

  private initPass(): Signal<WalletPassDrawerData | null> {
    return toSignal(
      toObservable(computed(() => (this.confirmationNumber() ? this.slug() : ''))).pipe(
        filter((slug) => this.isBrowser && !!slug),
        switchMap((slug) =>
          // The slug route does not know an event ID, which this page can also be opened on; the by-event route does.
          this.eventsService.getMyPass(slug).pipe(
            map((pass) => ({ pass, byEventId: false })),
            catchError((error: HttpErrorResponse) =>
              error.status === 404 ? this.eventsService.getMyPass(null, slug).pipe(map((pass) => ({ pass, byEventId: true }))) : throwError(() => error)
            ),
            map(({ pass, byEventId }): WalletPassDrawerData | null => {
              if (!pass.passUrls.apple && !pass.passUrls.google) return null;
              const eventName = this.eventName();
              return byEventId ? { slug: null, eventId: slug, eventName } : { slug, eventId: '', eventName };
            }),
            // No button is the answer to "not offered" (403, 404); the ticket and QR above stand on their own.
            catchError((error: HttpErrorResponse) => {
              if (error.status !== 403 && error.status !== 404) console.error('Wallet pass could not be read', error.status);
              return of(null);
            })
          )
        )
      ),
      { initialValue: null }
    );
  }
}
