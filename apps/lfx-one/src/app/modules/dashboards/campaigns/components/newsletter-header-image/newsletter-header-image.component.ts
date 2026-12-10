// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, effect, ElementRef, inject, input, Signal, signal } from '@angular/core';
import { outputFromObservable, takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { RadioButtonComponent } from '@components/radio-button/radio-button.component';
import {
  CREATIVE_ASSET_MAX_BYTES,
  CREATIVE_ASSET_MIME_TYPES,
  CREATIVE_ASSET_TOO_LARGE_MESSAGE,
  EMAIL_HERO_PREVIEW_HOSTS,
  HUBSPOT_CONTENT_HOST_PATTERN,
} from '@lfx-one/shared/constants';
import type { AudienceHeaderImage, NewsletterHeaderImageChoice, NewsletterHeaderImageMode } from '@lfx-one/shared/interfaces';
import { canonicalHttpUrl, driveFileId, normalizeDriveShareLink } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { serverAuthoredMessage } from '@shared/utils/http-error.utils';
import { map, Subscription } from 'rxjs';

const UPLOAD_FALLBACK_MESSAGE = 'The image could not be uploaded. Try again.';

/**
 * Which header image a newsletter issue is staged with: the previous issue's (kept as it is, the
 * default), a file the operator uploads, or a hosted image they link to — a Google Drive share
 * link included, which is turned into its download form before it is sent.
 *
 * The choice is reported as one normalised value (`NewsletterHeaderImageChoice`) that the
 * Campaigns page folds into the staging payload: `heroAssetId` for an upload, `heroImageUrl` for a
 * link, `heroLinkUrl` / `heroImageAlt` for both. campaign-service writes it INTO the previous
 * issue's header module, so the brand's header layout is kept and only the picture changes
 * (`internal/platform/hubspot/content_chrome.go`).
 *
 * An upload goes through `CampaignService.uploadCreativeAsset` under the `hubspot` owner, like a
 * platform picker's image: it needs a SAVED brief, which the page ensures on arrival at
 * Implement, and campaign-service resolves the asset scoped to that brief when the draft is staged.
 * The upload is not resumed after a tab switch: the page keeps this control mounted for the whole
 * Implement step, and an interrupted upload is simply picked again.
 *
 * The choice also carries what the email preview may SHOW for it (`previewUrl` / `previewName`):
 * the previous header when HubSpot hosts it, an uploaded file as a local `blob:` URL (the
 * browser reads its own copy; nothing is fetched), a linked image only on a trusted host, and a
 * name for the rest. The page's preview renders that beside a `Change image` action which calls
 * `focus()` here, so the one mounted control is where the change is made.
 */
@Component({
  selector: 'lfx-newsletter-header-image',
  imports: [ButtonComponent, InputTextComponent, RadioButtonComponent],
  templateUrl: './newsletter-header-image.component.html',
})
export class NewsletterHeaderImageComponent {
  // === Injections ===
  private readonly campaignService = inject(CampaignService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  // === Inputs ===
  /** The previous issue's header image, as the brand-newsletters read reports it; null when it has none or is not known yet. */
  public readonly previous = input<AudienceHeaderImage | null>(null);
  public readonly projectSlug = input('');
  /** The saved brief the upload is stored against; '' while the page is still saving it. */
  public readonly briefId = input('');
  /**
   * Whether this deployment admits creative-asset uploads: `null` while the capability read is
   * unanswered, which is NOT a no. The link and keep modes work either way.
   */
  public readonly available = input<boolean | null>(null);

  // === Form ===
  public readonly form = new FormGroup({
    mode: new FormControl<NewsletterHeaderImageMode>('keep', { nonNullable: true }),
    url: new FormControl('', { nonNullable: true }),
    alt: new FormControl('', { nonNullable: true }),
    link: new FormControl('', { nonNullable: true }),
  });

  // === Simple state ===
  protected readonly uploadStatus = signal<'idle' | 'uploading' | 'error'>('idle');
  protected readonly uploadError = signal('');
  /** The stored asset the upload answered with, '' until it does or once removed. */
  protected readonly assetId = signal('');
  protected readonly assetName = signal('');
  /**
   * A `blob:` URL of the picked file, for showing it before and after the upload; '' until a file
   * is picked, once it is removed, or where the runtime has no object URLs. Revoked whenever it is
   * replaced or dropped, and on destroy: an object URL is a live reference to the file's bytes.
   */
  protected readonly objectUrl = signal('');

  // === Derived state ===
  private readonly values = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), { initialValue: this.form.getRawValue() });
  protected readonly mode: Signal<NewsletterHeaderImageMode> = computed(() => this.values().mode);
  protected readonly previousThumbnail: Signal<string> = this.initPreviousThumbnail();
  protected readonly previousLabel: Signal<string> = this.initPreviousLabel();
  /** The link, after a Drive share link is turned into its download form, in the canonical form the BFF forwards; '' when unusable. */
  protected readonly linkTarget: Signal<string> = computed(() => canonicalHttpUrl(normalizeDriveShareLink(this.values().url)));
  protected readonly linkIsDrive: Signal<boolean> = computed(() => driveFileId(this.values().url) !== '');
  /** The link, when the preview may load it: https on a HubSpot content host or a Foundation event host; '' for any other. */
  protected readonly linkPreviewUrl: Signal<string> = this.initLinkPreviewUrl();
  protected readonly linkTyped: Signal<boolean> = computed(() => this.values().url.trim() !== '');
  protected readonly uploadAllowed: Signal<boolean> = computed(() => this.available() === true && this.briefId() !== '' && this.uploadStatus() !== 'uploading');
  protected readonly uploadHint: Signal<string> = this.initUploadHint();
  /** The choice the page stages with: see `NewsletterHeaderImageChoice`. */
  public readonly choice: Signal<NewsletterHeaderImageChoice> = this.initChoice();
  public readonly choiceChange = outputFromObservable(toObservable(this.choice));

  private uploadSub: Subscription | null = null;

  public constructor() {
    // The previous header's alt text and link are the natural defaults for a replacement: the
    // same brand, the same destination. Filled once, and never over something the operator typed.
    effect(() => {
      const prev = this.previous();
      if (!prev) return;
      if (this.form.controls.alt.pristine) this.form.controls.alt.setValue(prev.alt ?? '');
      if (this.form.controls.link.pristine) this.form.controls.link.setValue(prev.link ?? '');
    });
    this.destroyRef.onDestroy(() => this.dropObjectUrl());
  }

  /**
   * Bring the control into view and put focus on the chosen mode: the page's preview offers a
   * `Change image` action, and this is where the change is made. A browser without
   * `scrollIntoView` (the test runtime) still gets the focus.
   */
  public focus(): void {
    const el = this.host.nativeElement;
    el.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    el.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus({ preventScroll: true });
  }

  protected onFilePicked(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    // Cleared so picking the same file again after a failure fires `change` again.
    inputEl.value = '';
    if (!file) return;
    if (!(CREATIVE_ASSET_MIME_TYPES as readonly string[]).includes(file.type)) {
      this.failUpload('Choose a PNG or JPEG image.');
      return;
    }
    if (file.size > CREATIVE_ASSET_MAX_BYTES) {
      this.failUpload(CREATIVE_ASSET_TOO_LARGE_MESSAGE);
      return;
    }
    const projectSlug = this.projectSlug();
    const briefId = this.briefId();
    if (projectSlug === '' || briefId === '') {
      this.failUpload('The brief is not saved yet. Try again in a moment.');
      return;
    }
    this.uploadSub?.unsubscribe();
    this.uploadStatus.set('uploading');
    this.uploadError.set('');
    this.assetId.set('');
    this.assetName.set(file.name);
    this.dropObjectUrl();
    // A runtime without object URLs simply does not show the picture; the upload goes ahead.
    if (typeof URL.createObjectURL === 'function') this.objectUrl.set(URL.createObjectURL(file));
    const upload$ = this.campaignService.uploadCreativeAsset(file, projectSlug, briefId, 'hubspot');
    this.uploadSub = upload$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (asset) => {
        this.campaignService.forgetCreativeAssetUpload('hubspot', upload$);
        this.assetId.set(asset.id);
        this.uploadStatus.set('idle');
      },
      error: (err: unknown) => {
        this.campaignService.forgetCreativeAssetUpload('hubspot', upload$);
        this.failUpload(serverAuthoredMessage(err, UPLOAD_FALLBACK_MESSAGE));
      },
    });
  }

  /** Forget the uploaded image (the stored asset stays in the brief's library, unused) or abort the upload. */
  protected onAssetRemove(): void {
    this.uploadSub?.unsubscribe();
    this.uploadSub = null;
    this.campaignService.cancelCreativeAssetUpload('hubspot');
    this.assetId.set('');
    this.assetName.set('');
    this.dropObjectUrl();
    this.uploadStatus.set('idle');
    this.uploadError.set('');
  }

  /**
   * The previous header, loaded as a picture only when HubSpot hosts it. Any other host is named
   * instead: binding an arbitrary `src` makes the operator's browser fetch it, the same reason the
   * event hero preview names rather than loads (`emailHeroImageHost` on the Campaigns page).
   */
  private initPreviousThumbnail(): Signal<string> {
    return computed(() => {
      try {
        const url = new URL(this.previous()?.src ?? '');
        return url.protocol === 'https:' && HUBSPOT_CONTENT_HOST_PATTERN.test(url.hostname) ? url.href : '';
      } catch {
        return '';
      }
    });
  }

  /** What the previous header is called: its alt text, else its file name. */
  private initPreviousLabel(): Signal<string> {
    return computed(() => {
      const prev = this.previous();
      if (!prev) return '';
      const alt = (prev.alt ?? '').trim();
      if (alt !== '') return alt;
      try {
        return decodeURIComponent(new URL(prev.src).pathname.split('/').pop() ?? '') || 'the previous header image';
      } catch {
        return 'the previous header image';
      }
    });
  }

  private initUploadHint(): Signal<string> {
    return computed(() => {
      if (this.available() === false) return 'Image uploads are not available here. Keep the previous header or use an image link.';
      if (this.available() === null) return 'Uploads are offered once this deployment’s image capabilities have loaded.';
      if (this.briefId() === '') return 'The brief is still being saved. Uploads open as soon as that finishes.';
      return 'PNG or JPEG, up to 10 MB. It is shown 600 pixels wide, in place of the previous header.';
    });
  }

  /**
   * Same rule as the previous header's thumbnail, plus the Foundation's own event hosts the
   * page's hero preview trusts: a pasted link is the operator's own, but a link to a host inside
   * their network would still make their browser fetch it, so any other host is named instead.
   */
  private initLinkPreviewUrl(): Signal<string> {
    return computed(() => {
      try {
        const url = new URL(this.linkTarget());
        const trusted = HUBSPOT_CONTENT_HOST_PATTERN.test(url.hostname) || EMAIL_HERO_PREVIEW_HOSTS.has(url.hostname);
        return url.protocol === 'https:' && trusted ? url.href : '';
      } catch {
        return '';
      }
    });
  }

  private initChoice(): Signal<NewsletterHeaderImageChoice> {
    return computed(() => {
      const values = this.values();
      const alt = values.alt.trim();
      const link = canonicalHttpUrl(values.link);
      switch (values.mode) {
        case 'upload': {
          const assetId = this.assetId();
          return { mode: 'upload', assetId, imageUrl: '', alt, link, ready: assetId !== '', previewUrl: this.objectUrl(), previewName: this.assetName() };
        }
        case 'link': {
          const imageUrl = this.linkTarget();
          return { mode: 'link', assetId: '', imageUrl, alt, link, ready: imageUrl !== '', previewUrl: this.linkPreviewUrl(), previewName: hostOf(imageUrl) };
        }
        default:
          return {
            mode: 'keep',
            assetId: '',
            imageUrl: '',
            alt: '',
            link: '',
            ready: true,
            previewUrl: this.previousThumbnail(),
            previewName: this.previousLabel(),
          };
      }
    });
  }

  /**
   * A refused or failed upload leaves no picture and no name behind: the choice's `previewUrl`
   * and `previewName` are read by the page's preview, which otherwise kept showing the file as
   * "Uploading…" beside the refusal this control shows.
   */
  private failUpload(message: string): void {
    this.assetId.set('');
    this.assetName.set('');
    this.dropObjectUrl();
    this.uploadStatus.set('error');
    this.uploadError.set(message);
  }

  private dropObjectUrl(): void {
    const url = this.objectUrl();
    if (url === '') return;
    this.objectUrl.set('');
    if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
  }
}

/** The host of an http(s) URL, '' for anything else: what a link is called when it is not loaded. */
function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}
