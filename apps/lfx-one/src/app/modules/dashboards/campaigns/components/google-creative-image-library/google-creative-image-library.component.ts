// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, inject, input, OnInit, output, signal, viewChild } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { FileUploadComponent } from '@components/file-upload/file-upload.component';
import { RadioButtonComponent } from '@components/radio-button/radio-button.component';
import { SelectComponent } from '@components/select/select.component';
import { GOOGLE_CREATIVE_CROP_PREVIEW_EDGE, GOOGLE_CREATIVE_IMAGE_MAX_BYTES } from '@lfx-one/shared/constants';
import type { GoogleCreativeCropChoice, GoogleCreativeCropUpload, GoogleCreativeImageSlotView } from '@lfx-one/shared/interfaces';
import { googleCreativeCropPlan, googleCreativeImageRatioLabel } from '@lfx-one/shared/utils';
import type { FileSelectEvent } from 'primeng/fileupload';

import { GOOGLE_IMAGE_CROP_CANVAS } from './google-image-crop.browser';

/**
 * One Google creative image slot's stored-image controls: the images held in it, a picker over the
 * brief's library narrowed to the images that fit the slot, and an upload into that library.
 *
 * Presentational. The Implement tab owns every piece of state — which images are held, the upload
 * in flight, the library read — and hands this a finished {@link GoogleCreativeImageSlotView}, so
 * the payload, the draft and the Create block all read the one copy. This only renders it and says
 * what the operator did.
 *
 * The one thing it does itself is the crop (#7459): a chosen file that misfits the slot is measured
 * here, and either offered as a centred crop into one of `slot.cropTargets` — with a preview, and
 * emitted as `cropUpload` once the operator confirms — or refused as too small for all of them. A
 * file that fits, or that this browser cannot read, goes to `upload` as before.
 */
@Component({
  selector: 'lfx-google-creative-image-library',
  imports: [ReactiveFormsModule, ButtonComponent, FileUploadComponent, RadioButtonComponent, SelectComponent],
  templateUrl: './google-creative-image-library.component.html',
})
export class GoogleCreativeImageLibraryComponent implements OnInit {
  // === Private Injections / Queries ===
  private readonly document = inject(DOCUMENT);
  private readonly canvas = inject(GOOGLE_IMAGE_CROP_CANVAS);
  private readonly uploader = viewChild(FileUploadComponent);

  // === Inputs ===
  public readonly slot = input.required<GoogleCreativeImageSlotView>();
  /** The `accept` list for the file chooser — `CREATIVE_ASSET_MIME_TYPES`, joined by the host. */
  public readonly accept = input('');

  // === Outputs ===
  /** A library image chosen for this slot, by asset id. */
  public readonly pick = output<string>();
  /** A held image taken out of this slot, by asset id. The stored asset stays in the library. */
  public readonly remove = output<string>();
  /** A file chosen to upload into the library and hold in this slot. */
  public readonly upload = output<File>();
  /** A cropped image to upload into the library and hold in the slot it names. */
  public readonly cropUpload = output<GoogleCreativeCropUpload>();
  /** Abandon the upload running for this slot. */
  public readonly cancelUpload = output<void>();
  /**
   * True while a chosen file is being measured or a crop is open or encoding, false once it is
   * uploaded, cancelled or refused, so the host can hold Create on an image the operator has
   * chosen but not yet sent.
   */
  public readonly cropPending = output<boolean>();

  // === Forms ===
  /**
   * The picker's own control. Reset after every pick: it is an "add" action rather than a value
   * the slot keeps, and what the slot holds is the host's `held` list.
   */
  protected readonly pickForm = new FormGroup({ asset: new FormControl('', { nonNullable: true }) });
  /** The crop the operator chose, by target slot key. */
  protected readonly cropForm = new FormGroup({ target: new FormControl('', { nonNullable: true }) });

  // === Writable Signals ===
  /** The crops offered for the file being cropped; empty when none is open. */
  protected readonly cropChoices = signal<GoogleCreativeCropChoice[]>([]);
  /** The file being cropped, by name. */
  protected readonly cropFileName = signal('');
  /** True while a file is measured or a crop encoded. */
  protected readonly cropBusy = signal(false);
  /** Why a chosen file was refused or could not be cropped, or `''`. */
  protected readonly cropError = signal('');

  // === Private state ===
  private cropFile: File | null = null;
  private cropBitmap: ImageBitmap | null = null;
  /**
   * Bumped by every file pick, Cancel, confirm and destroy, so an await that settles after one of
   * them sees a different run and drops its result instead of acting on a crop no longer open.
   */
  private cropRun = 0;
  /** The last `cropPending` emitted, so it is emitted only on a change. */
  private pending = false;
  /** Set on destroy: an output may not emit once its component is gone. */
  private destroyed = false;

  public constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.closeCrop();
    });
  }

  /**
   * Clear any pending mark the host holds for this slot. A control destroyed with its crop open cannot
   * emit, so the mark it set outlives it; a control mounted for the same slot again (the section
   * ticked again, or its format chosen again) has no crop, and says so before the hold can bite.
   */
  public ngOnInit(): void {
    this.cropPending.emit(false);
  }

  // === Protected Methods ===
  protected onPick(): void {
    const id = this.pickForm.controls.asset.value;
    this.pickForm.controls.asset.setValue('', { emitEvent: false });
    if (id) this.pick.emit(id);
  }

  /**
   * Hand the chosen file to the host, or open a crop when it misfits the slot, and clear the chooser
   * so choosing the same file again is a new selection rather than no change.
   */
  protected async onFileSelect(event: FileSelectEvent): Promise<void> {
    const file = event.files?.[0];
    this.uploader()?.clear();
    this.closeCrop();
    if (!file) return;
    // A type the library refuses goes to the host, which refuses it with its own message.
    if (file.type !== 'image/png' && file.type !== 'image/jpeg') {
      this.upload.emit(file);
      return;
    }
    const run = this.cropRun;
    this.cropBusy.set(true);
    this.setPending(true);
    const encoded = await this.canvas.decodeImage(file, 'none');
    const size = encoded ? { width: encoded.width, height: encoded.height } : null;
    encoded?.close();
    if (run !== this.cropRun) return;
    if (!size || googleCreativeCropPlan(size, this.slot().shape, this.slot().cropTargets).kind === 'fits') {
      // Unreadable here, or already the slot's shape as encoded: upload as before, and campaign-service checks it.
      this.cropBusy.set(false);
      this.setPending(false);
      this.upload.emit(file);
      return;
    }
    // A misfit as encoded is planned again on the displayed size before it is offered or refused: an EXIF
    // rotation can make it fit, or crop, as the operator sees it.
    await this.openCrop(file, run);
  }

  /** Encode the chosen crop at full size and hand it to the host for the slot it targets. */
  protected async onCropConfirm(): Promise<void> {
    const choice = this.cropChoices().find((option) => option.target.key === this.cropForm.controls.target.value);
    const source = this.cropFile;
    if (!choice || !this.cropBitmap || !source) return;
    const run = this.cropRun;
    this.cropBusy.set(true);
    const type = source.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await this.canvas.encodeCanvas(this.canvas.drawCrop(this.document, this.cropBitmap, choice.rect), type);
    if (run !== this.cropRun) return;
    this.cropBusy.set(false);
    if (!blob) {
      this.cropError.set('This browser could not crop the image. Crop it to the shape the field takes and upload it again.');
      return;
    }
    if (blob.size > GOOGLE_CREATIVE_IMAGE_MAX_BYTES) {
      this.cropError.set(`The cropped image is over ${GOOGLE_CREATIVE_IMAGE_MAX_BYTES / (1024 * 1024)} MB, the most Google takes. Choose a smaller file.`);
      return;
    }
    const stem = source.name.replace(/\.[^.]*$/, '');
    const file = new File([blob], `${stem}-${choice.ratio.replace(':', 'x')}.${type === 'image/png' ? 'png' : 'jpg'}`, { type });
    this.closeCrop();
    this.cropUpload.emit({ slotKey: choice.target.key, file });
  }

  protected onCropCancel(): void {
    this.closeCrop();
  }

  // === Private Helpers ===
  /**
   * Decode the file as the operator sees it and build one preview per crop that fits it.
   *
   * Re-planned on the displayed size, since the crop carries no EXIF: an EXIF-rotated photo is
   * cropped as it is seen. One that misfits only as ENCODED — it already has the slot's shape once
   * rotated — is offered as a whole-image "crop" into this slot, which bakes the rotation into the
   * pixels; uploading it as it is would be refused upstream, which reads the encoded frame.
   */
  private async openCrop(file: File, run: number): Promise<void> {
    const bitmap = await this.canvas.decodeImage(file, 'from-image');
    if (run !== this.cropRun) {
      bitmap?.close();
      return;
    }
    this.cropBusy.set(false);
    const slot = this.slot();
    const plan = bitmap ? googleCreativeCropPlan({ width: bitmap.width, height: bitmap.height }, slot.shape, slot.cropTargets) : null;
    if (!bitmap || !plan || plan.kind === 'tooSmall') {
      bitmap?.close();
      this.setPending(false);
      this.cropError.set(plan?.kind === 'tooSmall' ? plan.message : 'This browser could not read the image. Choose another file.');
      return;
    }
    const options =
      plan.kind === 'crop'
        ? plan.options
        : [
            {
              target: { key: slot.key, label: slot.label, shape: slot.shape },
              rect: { x: 0, y: 0, width: bitmap.width, height: bitmap.height },
              ratio: googleCreativeImageRatioLabel(slot.shape),
            },
          ];
    this.cropFile = file;
    this.cropBitmap = bitmap;
    this.cropFileName.set(file.name);
    this.cropChoices.set(
      options.map((option) => ({
        ...option,
        preview: this.canvas.drawCrop(this.document, bitmap, option.rect, GOOGLE_CREATIVE_CROP_PREVIEW_EDGE).toDataURL('image/png'),
      }))
    );
    this.cropForm.controls.target.setValue(options[0].target.key);
  }

  private setPending(pending: boolean): void {
    if (pending === this.pending) return;
    this.pending = pending;
    if (!this.destroyed) this.cropPending.emit(pending);
  }

  private closeCrop(): void {
    this.cropRun++;
    this.setPending(false);
    this.cropBusy.set(false);
    this.cropBitmap?.close();
    this.cropBitmap = null;
    this.cropFile = null;
    this.cropChoices.set([]);
    this.cropFileName.set('');
    this.cropError.set('');
  }
}
