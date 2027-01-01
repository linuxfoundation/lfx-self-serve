// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA } from '@angular/cdk/dialog';
import { DOCUMENT } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { QrCodeComponent } from '@components/qr-code/qr-code.component';
import { RegistrationConfirmationComponent } from '@components/registration-confirmation/registration-confirmation.component';
import { WALLET_GOOGLE_SAVE_URL } from '@lfx-one/shared/constants';
import { MyPassResponse, WalletPassDrawerData } from '@lfx-one/shared/interfaces';
import { EventsService } from '@services/events.service';
import { UserService } from '@services/user.service';
import { UiDrawerComponent } from '@shared/uikit/drawer/drawer.component';
import { switchMap, throwError } from 'rxjs';

type PassLoadState = 'loading' | 'ready' | 'unavailable';

/**
 * "Your pass" view for one registered event (#6561), opened with `UiDrawerService` and the slug (null for a row with none), the row's event id and the event name as `data`: the confirmation QR
 * in-app, plus Add to Apple Wallet / Google Wallet when the server returned a signing-backed URL for that platform. The QR carries the
 * confirmation number and nothing else. The pass is read once, when the drawer opens.
 */
@Component({
  selector: 'lfx-wallet-pass-drawer',
  imports: [UiDrawerComponent, QrCodeComponent, RegistrationConfirmationComponent],
  templateUrl: './wallet-pass-drawer.component.html',
})
export class WalletPassDrawerComponent {
  private readonly data = inject<WalletPassDrawerData>(DIALOG_DATA);
  private readonly eventsService = inject(EventsService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly eventName = this.data.eventName;
  protected readonly user = inject(UserService).user;
  /** Flips to false if the official Apple badge file is not deployed, so the button still shows as text. */
  protected readonly appleBadgeAvailable = signal(true);
  protected readonly pass = signal<MyPassResponse | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  /** Google Wallet could not be reached on tap; the drawer stays open with the QR. */
  protected readonly googleFailed = signal(false);
  protected readonly googleBusy = signal(false);
  protected readonly state = computed<PassLoadState>(() => {
    if (this.loading()) return 'loading';
    return this.failed() || !this.pass() ? 'unavailable' : 'ready';
  });

  public constructor() {
    this.eventsService
      .getMyPass(this.data.slug, this.data.eventId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (pass) => {
          this.pass.set(pass);
          this.loading.set(false);
        },
        error: () => {
          this.failed.set(true);
          this.loading.set(false);
        },
      });
  }

  /**
   * The Apple and Google URLs carry a token that expires after a few minutes, so the tap asks for a fresh one rather than trusting the one already
   * on screen. Google's link also creates the pass at Google, which therefore happens on tap and not when the drawer opens.
   */
  protected addToWallet(platform: 'apple' | 'google'): void {
    if (platform === 'google') {
      this.addToGoogleWallet();
      return;
    }
    // Cancelled with the component: a slow fresh-pass request must not redirect someone who has already navigated away.
    this.eventsService
      .getMyPass(this.data.slug, this.data.eventId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (fresh) => {
          const url = fresh.passUrls.apple;
          if (url) this.navigate(url);
          else this.failed.set(true);
        },
        error: () => this.failed.set(true),
      });
  }

  protected navigate(url: string): void {
    this.document.location.assign(url);
  }

  /**
   * Resolves the save link through an error-handled API call and navigates only on success. On any failure (the pass read, the Google call, or an
   * unexpected link) the drawer stays open with the QR and a short message, instead of the browser landing on a raw error response.
   */
  private addToGoogleWallet(): void {
    this.googleFailed.set(false);
    this.googleBusy.set(true);
    this.eventsService
      .getMyPass(this.data.slug, this.data.eventId)
      .pipe(
        switchMap((fresh) => {
          const passUrl = fresh.passUrls.google;
          return passUrl ? this.eventsService.getGoogleSaveUrl(passUrl) : throwError(() => new Error('no google url'));
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ url }) => {
          this.googleBusy.set(false);
          if (url?.startsWith(WALLET_GOOGLE_SAVE_URL)) this.navigate(url);
          else this.googleFailed.set(true);
        },
        error: () => {
          this.googleBusy.set(false);
          this.googleFailed.set(true);
        },
      });
  }
}
