// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { GoogleCreativeImageSlotView } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GoogleCreativeImageLibraryComponent } from './google-creative-image-library.component';
import { GOOGLE_IMAGE_CROP_CANVAS } from './google-image-crop.browser';

// jsdom has no createImageBitmap or drawing canvas: the crop's browser half is stood in for (#7459).
const canvas = {
  decodeImage: vi.fn(),
  drawCrop: vi.fn(() => ({ toDataURL: () => 'data:image/jpeg;base64,AA==' })),
  encodeCanvas: vi.fn(async () => new Blob(['cropped'], { type: 'image/jpeg' })),
};

describe('GoogleCreativeImageLibraryComponent', () => {
  const KEY = 'displayCreative.logoImages';
  let fixture: ComponentFixture<GoogleCreativeImageLibraryComponent>;

  const view = (patch: Partial<GoogleCreativeImageSlotView> = {}): GoogleCreativeImageSlotView => ({
    key: KEY,
    label: 'Logo images (4:1)',
    requirement: '4:1 (within 1%), at least 512x128 px',
    held: [],
    options: [{ label: '1200x300 PNG · 22222222', value: 'asset-2' }],
    optionsNote: '',
    canAdd: true,
    uploading: false,
    error: '',
    shape: { ratioW: 4, ratioH: 1, minWidth: 512, minHeight: 128 },
    cropTargets: [],
    ...patch,
  });
  const q = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GoogleCreativeImageLibraryComponent],
      providers: [provideHttpClient(), { provide: GOOGLE_IMAGE_CROP_CANVAS, useValue: canvas }],
    }).compileComponents();
    fixture = TestBed.createComponent(GoogleCreativeImageLibraryComponent);
  });

  function render(slot: GoogleCreativeImageSlotView): void {
    fixture.componentRef.setInput('slot', slot);
    fixture.detectChanges();
  }

  it('states the requirement and offers the picker and the upload', () => {
    render(view());

    expect(q(`google-image-library-requirement-${KEY}`)?.textContent).toContain('4:1 (within 1%), at least 512x128 px');
    expect(q(`google-image-library-pick-${KEY}`)).not.toBeNull();
    expect(q(`google-image-library-upload-${KEY}`)).not.toBeNull();
  });

  it('emits a pick and resets the picker for the next one', () => {
    render(view());
    const picks: string[] = [];
    fixture.componentInstance.pick.subscribe((id) => picks.push(id));
    const c = fixture.componentInstance as unknown as { pickForm: { controls: { asset: { setValue(v: string): void; value: string } } }; onPick(): void };
    c.pickForm.controls.asset.setValue('asset-2');
    c.onPick();

    expect(picks).toEqual(['asset-2']);
    expect(c.pickForm.controls.asset.value).toBe('');
  });

  it('lists held images with their problem and emits a remove', () => {
    render(view({ held: [{ id: 'asset-1', label: 'old.png', problem: 'Stored for a different brief.' }] }));
    const removed: string[] = [];
    fixture.componentInstance.remove.subscribe((id) => removed.push(id));

    expect(q(`google-image-library-problem-${KEY}-asset-1`)?.textContent).toContain('Stored for a different brief.');
    (q(`google-image-library-remove-${KEY}-asset-1`)?.querySelector('button') as HTMLButtonElement).click();
    expect(removed).toEqual(['asset-1']);
  });

  it('hides the picker and the upload on a full slot, saying so', () => {
    render(view({ canAdd: false, optionsNote: 'This slot is full.' }));

    expect(q(`google-image-library-pick-${KEY}`)).toBeNull();
    expect(q(`google-image-library-upload-${KEY}`)).toBeNull();
    expect(q(`google-image-library-note-${KEY}`)?.textContent).toContain('This slot is full.');
  });

  it('shows a running upload with Cancel in place of the chooser, and a failure as an alert', () => {
    render(view({ uploading: true }));
    expect(q(`google-image-library-cancel-${KEY}`)).not.toBeNull();
    expect(q(`google-image-library-upload-${KEY}`)).toBeNull();

    render(view({ error: 'image is not decodable' }));
    expect(q(`google-image-library-error-${KEY}`)?.getAttribute('role')).toBe('alert');
  });

  describe('crop on upload (#7459)', () => {
    const LANDSCAPE_KEY = 'demandGenCreative.marketingImages';
    const SQUARE_KEY = 'demandGenCreative.squareMarketingImages';
    const landscape = { ratioW: 191, ratioH: 100, minWidth: 600, minHeight: 314 };
    const square = { ratioW: 1, ratioH: 1, minWidth: 300, minHeight: 300 };
    const dgView = view({
      key: LANDSCAPE_KEY,
      label: 'Landscape images (1.91:1)',
      shape: landscape,
      cropTargets: [
        { key: LANDSCAPE_KEY, label: 'Landscape images (1.91:1)', shape: landscape },
        { key: SQUARE_KEY, label: 'Square images (1:1)', shape: square },
      ],
    });
    const choose = async (width: number, height: number): Promise<File> => {
      canvas.decodeImage.mockResolvedValue({ width, height, close: vi.fn() } as unknown as ImageBitmap);
      const file = new File(['x'], 'banner.jpg', { type: 'image/jpeg' });
      await (fixture.componentInstance as unknown as { onFileSelect(e: { files: File[] }): Promise<void> }).onFileSelect({ files: [file] });
      fixture.detectChanges();
      return file;
    };

    it('clears a pending mark left by an earlier control for the same slot when it mounts', () => {
      const pending: boolean[] = [];
      fixture.componentInstance.cropPending.subscribe((p) => pending.push(p));
      render(dgView);
      expect(pending).toEqual([false]);
    });

    it('offers a misfit 1920x1080 file as a crop with previews, and emits the chosen crop for its slot', async () => {
      render(dgView);
      const uploads: File[] = [];
      const crops: { slotKey: string; file: File }[] = [];
      fixture.componentInstance.upload.subscribe((f) => uploads.push(f));
      fixture.componentInstance.cropUpload.subscribe((c) => crops.push(c));
      const pending: boolean[] = [];
      fixture.componentInstance.cropPending.subscribe((p) => pending.push(p));

      await choose(1920, 1080);
      expect(q(`google-image-library-crop-preview-${LANDSCAPE_KEY}`)).not.toBeNull();
      expect(q(`google-image-library-crop-option-${SQUARE_KEY}`)?.textContent).toContain('1:1 for Square images (1:1) (1080x1080 px)');
      expect(q(`google-image-library-upload-${LANDSCAPE_KEY}`)).toBeNull();

      const c = fixture.componentInstance as unknown as { cropForm: { controls: { target: { setValue(v: string): void } } }; onCropConfirm(): Promise<void> };
      c.cropForm.controls.target.setValue(SQUARE_KEY);
      await c.onCropConfirm();

      expect(uploads).toEqual([]);
      expect(crops).toHaveLength(1);
      expect(crops[0].slotKey).toBe(SQUARE_KEY);
      expect(crops[0].file.name).toBe('banner-1x1.jpg');
      expect(pending).toEqual([true, false]);
    });

    it('refuses a file too small for every crop, and uploads a fitting one as it is', async () => {
      render(dgView);
      const uploads: File[] = [];
      fixture.componentInstance.upload.subscribe((f) => uploads.push(f));

      await choose(400, 250);
      expect(q(`google-image-library-crop-error-${LANDSCAPE_KEY}`)?.textContent).toContain('too small to crop');
      expect(uploads).toEqual([]);

      const file = await choose(1200, 628);
      expect(uploads).toEqual([file]);
    });

    it('crops an EXIF-rotated photo that fits only once rotated, rather than uploading the raw file Google reads sideways', async () => {
      // No crop target: as encoded it is a plain misfit, and only the displayed size shows it fits.
      render({ ...dgView, cropTargets: [] });
      const uploads: File[] = [];
      fixture.componentInstance.upload.subscribe((f) => uploads.push(f));
      // Encoded 628x1200 (misfits 1.91:1); displayed 1200x628 (fits).
      canvas.decodeImage
        .mockResolvedValueOnce({ width: 628, height: 1200, close: vi.fn() } as unknown as ImageBitmap)
        .mockResolvedValueOnce({ width: 1200, height: 628, close: vi.fn() } as unknown as ImageBitmap);
      await (fixture.componentInstance as unknown as { onFileSelect(e: { files: File[] }): Promise<void> }).onFileSelect({
        files: [new File(['x'], 'photo.jpg', { type: 'image/jpeg' })],
      });
      fixture.detectChanges();

      expect(uploads).toEqual([]);
      expect(q(`google-image-library-crop-option-${LANDSCAPE_KEY}`)?.textContent).toContain('1.91:1 for Landscape images (1.91:1) (1200x628 px)');
    });

    it('emits nothing when Cancel lands while the crop is being encoded', async () => {
      render(dgView);
      const crops: unknown[] = [];
      fixture.componentInstance.cropUpload.subscribe((c) => crops.push(c));
      await choose(1920, 1080);
      let finish: (b: Blob) => void = () => undefined;
      canvas.encodeCanvas.mockReturnValueOnce(new Promise<Blob>((resolve) => (finish = resolve)));
      const c = fixture.componentInstance as unknown as { onCropConfirm(): Promise<void>; onCropCancel(): void };

      const confirming = c.onCropConfirm();
      c.onCropCancel();
      finish(new Blob(['cropped'], { type: 'image/jpeg' }));
      await confirming;

      expect(crops).toEqual([]);
    });
  });
});
