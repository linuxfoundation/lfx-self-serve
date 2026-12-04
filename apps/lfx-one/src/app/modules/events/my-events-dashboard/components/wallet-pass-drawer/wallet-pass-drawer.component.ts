// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, model, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { QrCodeComponent } from '@components/qr-code/qr-code.component';
import { MyPassResponse } from '@lfx-one/shared/interfaces';
import { EventsService } from '@services/events.service';
import { DrawerModule } from 'primeng/drawer';
import { catchError, finalize, of, skip, switchMap } from 'rxjs';

type PassLoadState = 'loading' | 'ready' | 'unavailable';

/**
 * "Your pass" view for one registered event (#6561): the confirmation QR in-app, plus Add to Apple Wallet / Google Wallet when the
 * server returned a signing-backed URL for that platform. The QR carries the confirmation number and nothing else.
 */
@Component({
  selector: 'lfx-wallet-pass-drawer',
  imports: [DrawerModule, QrCodeComponent],
  templateUrl: './wallet-pass-drawer.component.html',
})
export class WalletPassDrawerComponent {
  private readonly eventsService = inject(EventsService);

  public readonly visible = model<boolean>(false);
  public readonly slug = input<string>('');
  public readonly eventName = input<string>('');

  protected readonly loading = signal(false);
  protected readonly state = computed<PassLoadState>(() => {
    if (this.loading()) return 'loading';
    return this.pass() ? 'ready' : 'unavailable';
  });

  // One signal, so opening a row (slug + visible changing together) starts one read.
  private readonly query = computed(() => ({ isVisible: this.visible(), slug: this.slug() }));

  protected readonly pass = this.initPass();

  private initPass() {
    return toSignal(
      toObservable(this.query).pipe(
        skip(1),
        switchMap(({ isVisible, slug }) => {
          if (!isVisible || !slug) return of<MyPassResponse | null>(null);
          this.loading.set(true);
          return this.eventsService.getMyPass(slug).pipe(
            catchError(() => of<MyPassResponse | null>(null)),
            finalize(() => this.loading.set(false))
          );
        })
      ),
      { initialValue: null }
    );
  }
}
