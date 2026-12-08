// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT } from '@angular/common';
import { Component, computed, DestroyRef, inject, input, model, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { QrCodeComponent } from '@components/qr-code/qr-code.component';
import { MyPassResponse } from '@lfx-one/shared/interfaces';
import { EventsService } from '@services/events.service';
import { DrawerModule } from 'primeng/drawer';
import { catchError, EMPTY, finalize, of, skip, switchMap } from 'rxjs';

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
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  public readonly visible = model<boolean>(false);
  public readonly slug = input<string>('');
  public readonly eventName = input<string>('');

  /** Flips to false if the official Apple badge file is not deployed, so the button still shows as text. */
  protected readonly appleBadgeAvailable = signal(true);
  protected readonly loading = signal(false);
  // Set only by a failed read, so closing the drawer (which clears the pass) never flashes the unavailable message mid slide-out.
  protected readonly failed = signal(false);
  protected readonly state = computed<PassLoadState>(() => {
    if (this.loading()) return 'loading';
    if (this.failed()) return 'unavailable';
    return this.pass() ? 'ready' : 'loading';
  });

  // One signal, so opening a row (slug + visible changing together) starts one read.
  private readonly query = computed(() => ({ isVisible: this.visible(), slug: this.slug() }));

  protected readonly pass = this.initPass();

  /**
   * The Apple and Google URLs carry a token that expires after a few minutes, so the tap asks for a fresh one rather than trusting the one already
   * on screen. Google's link also creates the pass at Google, which therefore happens on tap and not when the drawer opens.
   */
  protected addToWallet(platform: 'apple' | 'google'): void {
    // Cancelled with the component: a slow fresh-pass request must not redirect someone who has already navigated away.
    this.eventsService
      .getMyPass(this.slug())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (fresh) => {
          const url = fresh.passUrls[platform];
          if (url) this.navigate(url);
          else this.failed.set(true);
        },
        error: () => this.failed.set(true),
      });
  }

  protected navigate(url: string): void {
    this.document.location.assign(url);
  }

  private initPass() {
    return toSignal(
      toObservable(this.query).pipe(
        skip(1),
        switchMap(({ isVisible, slug }) => {
          // Closing keeps the last pass (no emission), so nothing flickers during the slide-out.
          if (!isVisible || !slug) return EMPTY;
          this.failed.set(false);
          this.loading.set(true);
          return this.eventsService.getMyPass(slug).pipe(
            catchError(() => {
              this.failed.set(true);
              return of<MyPassResponse | null>(null);
            }),
            finalize(() => this.loading.set(false))
          );
        })
      ),
      { initialValue: null }
    );
  }
}
