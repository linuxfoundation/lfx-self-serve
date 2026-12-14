// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, inject, input, OnInit, Signal, signal } from '@angular/core';
import { outputFromObservable, takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { RadioButtonComponent } from '@components/radio-button/radio-button.component';
import {
  CREATIVE_ASSET_MAX_BYTES,
  CREATIVE_ASSET_MIME_TYPES,
  CREATIVE_ASSET_TOO_LARGE_MESSAGE,
  NEWSLETTER_IMAGE_UPLOAD_FALLBACK_MESSAGE,
} from '@lfx-one/shared/constants';
import type { AudienceContentImage, CreativeAssetUploadOwner, NewsletterBodyImageChoice, NewsletterBodyImageMode } from '@lfx-one/shared/interfaces';
import { canonicalHttpUrl, driveFileId, normalizeDriveShareLink } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { serverAuthoredMessage } from '@shared/utils/http-error.utils';
import { imageHostOf, trustedImagePreviewUrl } from '@shared/utils/newsletter-image-preview.utils';
import { filter, map, Subscription } from 'rxjs';

/**
 * One of a newsletter issue's image slots: which picture goes where the previous issue had its
 * Nth content image (the `[Image N]` line in the copy). The previous issue's image is kept there
 * by default; the Nth image link in the issue's notes is offered in its place, and the operator
 * can upload a file or paste a link instead, a Google Drive share link included.
 *
 * A notes link whose address ends in an image extension is chosen for the slot until the operator
 * chooses otherwise. A Google Drive file link is offered but never chosen on its own: its address
 * cannot say whether the file is an image (a PDF agenda or a recording looks the same), so the
 * operator picks it after checking.
 *
 * The same control as the header image's (`NewsletterHeaderImageComponent`), per slot, reported
 * as one normalised value (`NewsletterBodyImageChoice`) that `NewsletterBodyImagesComponent`
 * gathers and the Campaigns page folds into the staging payload's `bodyImages`. An upload goes
 * through `CampaignService.uploadCreativeAsset` under this slot's own owner, so two slots'
 * uploads do not abort each other as two picks for the same owner would. An upload still running
 * when the slot is destroyed is cancelled: nothing resumes it, and the service would otherwise
 * hold the file.
 */
@Component({
  selector: 'lfx-newsletter-body-image-slot',
  imports: [ButtonComponent, InputTextComponent, RadioButtonComponent],
  templateUrl: './newsletter-body-image-slot.component.html',
})
export class NewsletterBodyImageSlotComponent implements OnInit {
  // === Injections ===
  private readonly campaignService = inject(CampaignService);
  private readonly destroyRef = inject(DestroyRef);

  // === Inputs ===
  /** The slot's number, 1-based: the previous issue's Nth content image and the copy's `[Image N]` line. */
  public readonly slot = input.required<number>();
  /** The previous issue's image in this slot; null when the slot is new (an image the notes add past the previous issue's). */
  public readonly previous = input<AudienceContentImage | null>(null);
  /** The image link the issue's notes offer this slot, already in download form; '' when the notes have none for it. */
  public readonly noteLink = input('');
  public readonly projectSlug = input('');
  /** The saved brief the upload is stored against; '' while the page is still saving it. */
  public readonly briefId = input('');
  /** Whether this deployment admits creative-asset uploads: `null` while unanswered, which is NOT a no. */
  public readonly available = input<boolean | null>(null);
  /**
   * This slot's choice from before the control was last destroyed, for the same brief (see
   * `NewsletterHeaderImageComponent.restore`). Read once, on init; null starts at the default.
   */
  public readonly restore = input<NewsletterBodyImageChoice | null>(null);

  // === Form ===
  public readonly form = new FormGroup({
    mode: new FormControl<NewsletterBodyImageMode>('keep', { nonNullable: true }),
    url: new FormControl('', { nonNullable: true }),
    alt: new FormControl('', { nonNullable: true }),
    link: new FormControl('', { nonNullable: true }),
  });

  // === Simple state ===
  protected readonly uploadStatus = signal<'idle' | 'uploading' | 'error'>('idle');
  protected readonly uploadError = signal('');
  protected readonly assetId = signal('');
  protected readonly assetName = signal('');
  /** A `blob:` URL of the picked file; revoked when replaced, dropped or on destroy. */
  protected readonly objectUrl = signal('');

  // === Derived state ===
  private readonly values = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), { initialValue: this.form.getRawValue() });
  protected readonly mode: Signal<NewsletterBodyImageMode> = computed(() => this.values().mode);
  protected readonly owner: Signal<CreativeAssetUploadOwner> = computed((): CreativeAssetUploadOwner => `hubspot-image-${this.slot()}`);
  protected readonly previousThumbnail: Signal<string> = computed(() => trustedImagePreviewUrl(this.previous()?.src ?? '', false));
  protected readonly previousLabel: Signal<string> = this.initPreviousLabel();
  protected readonly noteLinkHost: Signal<string> = computed(() => imageHostOf(this.noteLink()));
  protected readonly noteLinkIsDrive: Signal<boolean> = computed(() => driveFileId(this.noteLink()) !== '');
  /** The pasted link, after a Drive share link is turned into its download form, in canonical form; '' when unusable. */
  protected readonly linkTarget: Signal<string> = computed(() => canonicalHttpUrl(normalizeDriveShareLink(this.values().url)));
  protected readonly linkIsDrive: Signal<boolean> = computed(() => driveFileId(this.values().url) !== '');
  protected readonly linkTyped: Signal<boolean> = computed(() => this.values().url.trim() !== '');
  protected readonly uploadAllowed: Signal<boolean> = computed(() => this.available() === true && this.briefId() !== '' && this.uploadStatus() !== 'uploading');
  protected readonly uploadHint: Signal<string> = this.initUploadHint();
  /** The choice the page stages with: see `NewsletterBodyImageChoice`. */
  public readonly choice: Signal<NewsletterBodyImageChoice> = this.initChoice();
  public readonly choiceChange = outputFromObservable(toObservable(this.choice));

  private uploadSub: Subscription | null = null;

  public constructor() {
    // The previous image's alt text and link are the natural defaults for a replacement. Filled
    // once, never over something the operator typed.
    toObservable(this.previous)
      .pipe(
        filter((prev): prev is AudienceContentImage => prev !== null),
        takeUntilDestroyed()
      )
      .subscribe((prev) => {
        if (this.form.controls.alt.pristine) this.form.controls.alt.setValue(prev.alt ?? '');
        if (this.form.controls.link.pristine) this.form.controls.link.setValue(prev.link ?? '');
      });
    // An image link in the notes is what the operator asked for in this slot, so it is chosen
    // until they choose otherwise, unless it is a Drive file, which they choose themselves (see
    // above); a link that leaves the notes takes its choice with it.
    toObservable(this.noteLink)
      .pipe(takeUntilDestroyed())
      .subscribe((link) => {
        const mode = this.form.controls.mode;
        if (link !== '' && mode.pristine && driveFileId(link) === '') mode.setValue('notes');
        if (link === '' && mode.value === 'notes') mode.setValue('keep');
      });
    this.destroyRef.onDestroy(() => {
      if (this.uploadStatus() === 'uploading') this.campaignService.cancelCreativeAssetUpload(this.owner());
      this.dropObjectUrl();
    });
  }

  public ngOnInit(): void {
    const restore = this.restore();
    if (restore === null) return;
    if (restore.mode === 'keep') {
      // A notes link the operator turned down stays turned down while the notes still name it; a
      // keep that declined nothing restores nothing, so a link added to the notes since is offered.
      if (restore.declinedNoteLink && restore.declinedNoteLink === this.noteLink()) this.form.controls.mode.markAsDirty();
      return;
    }
    if (restore.mode === 'upload') {
      this.assetId.set(restore.assetId);
      this.assetName.set(restore.assetId === '' ? '' : restore.previewName);
    }
    this.form.setValue({ mode: restore.mode, url: restore.mode === 'link' ? restore.imageUrl : '', alt: restore.alt, link: restore.link });
    // Dirty, so neither the previous image's defaults nor the notes link overwrite what is restored.
    this.form.markAsDirty();
    for (const control of Object.values(this.form.controls)) control.markAsDirty();
  }

  protected onFilePicked(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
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
    if (typeof URL.createObjectURL === 'function') this.objectUrl.set(URL.createObjectURL(file));
    const owner = this.owner();
    const upload$ = this.campaignService.uploadCreativeAsset(file, projectSlug, briefId, owner);
    this.uploadSub = upload$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (asset) => {
        this.campaignService.forgetCreativeAssetUpload(owner, upload$);
        this.assetId.set(asset.id);
        this.uploadStatus.set('idle');
      },
      error: (err: unknown) => {
        this.campaignService.forgetCreativeAssetUpload(owner, upload$);
        this.failUpload(serverAuthoredMessage(err, NEWSLETTER_IMAGE_UPLOAD_FALLBACK_MESSAGE));
      },
    });
  }

  /** Forget the uploaded image (the stored asset stays in the brief's library, unused) or abort the upload. */
  protected onAssetRemove(): void {
    this.uploadSub?.unsubscribe();
    this.uploadSub = null;
    this.campaignService.cancelCreativeAssetUpload(this.owner());
    this.assetId.set('');
    this.assetName.set('');
    this.dropObjectUrl();
    this.uploadStatus.set('idle');
    this.uploadError.set('');
  }

  /** What the previous image is called: its alt text, else its file name. */
  private initPreviousLabel(): Signal<string> {
    return computed(() => {
      const prev = this.previous();
      if (!prev) return '';
      const alt = (prev.alt ?? '').trim();
      if (alt !== '') return alt;
      try {
        return decodeURIComponent(new URL(prev.src).pathname.split('/').pop() ?? '') || 'the previous issue’s image';
      } catch {
        return 'the previous issue’s image';
      }
    });
  }

  private initUploadHint(): Signal<string> {
    return computed(() => {
      if (this.available() === false) return 'Image uploads are not available here. Keep the previous image or use an image link.';
      if (this.available() === null) return 'Uploads are offered once this deployment’s image capabilities have loaded.';
      if (this.briefId() === '') return 'The brief is still being saved. Uploads open as soon as that finishes.';
      return 'PNG or JPEG, up to 10 MB. It is shown where the previous issue had this image.';
    });
  }

  private initChoice(): Signal<NewsletterBodyImageChoice> {
    return computed(() => {
      const values = this.values();
      const slot = this.slot();
      const previous = this.previous() ?? undefined;
      const alt = values.alt.trim();
      const link = canonicalHttpUrl(values.link);
      const base = { slot, alt, link, ...(previous ? { previous } : {}) };
      switch (values.mode) {
        case 'upload': {
          const assetId = this.assetId();
          return { ...base, mode: 'upload', assetId, imageUrl: '', ready: assetId !== '', previewUrl: this.objectUrl(), previewName: this.assetName() };
        }
        case 'link': {
          const imageUrl = this.linkTarget();
          return {
            ...base,
            mode: 'link',
            assetId: '',
            imageUrl,
            ready: imageUrl !== '',
            previewUrl: trustedImagePreviewUrl(imageUrl, true),
            previewName: imageHostOf(imageUrl),
          };
        }
        case 'notes': {
          const imageUrl = this.noteLink();
          return {
            ...base,
            mode: 'notes',
            assetId: '',
            imageUrl,
            ready: imageUrl !== '',
            previewUrl: trustedImagePreviewUrl(imageUrl, true),
            previewName: imageHostOf(imageUrl),
          };
        }
        default: {
          // The notes link this keep turns down, when the operator chose keep over it (a dirty
          // mode: the notes link is otherwise chosen for them), so a re-mount does not choose it again.
          const declinedNoteLink = this.form.controls.mode.dirty ? this.noteLink() : '';
          return {
            ...base,
            mode: 'keep',
            assetId: '',
            imageUrl: '',
            alt: '',
            link: '',
            ready: true,
            previewUrl: this.previousThumbnail(),
            previewName: this.previousLabel(),
            ...(declinedNoteLink !== '' ? { declinedNoteLink } : {}),
          };
        }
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
