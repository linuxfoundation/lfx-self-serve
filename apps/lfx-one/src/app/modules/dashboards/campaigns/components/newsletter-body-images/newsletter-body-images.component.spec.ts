// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { AudienceContentImage, CreativeAssetUploadResult, NewsletterBodyImageChoice } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { Observable, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NewsletterBodyImageSlotComponent } from './newsletter-body-image-slot.component';
import { NewsletterBodyImagesComponent } from './newsletter-body-images.component';

const TEAM: AudienceContentImage = {
  src: 'https://f.hubspotusercontent10.net/hubfs/1/team.png',
  alt: 'The team',
  link: 'https://acme.example/team',
  position: 0.5,
};
const KEYNOTE: AudienceContentImage = { src: 'https://cdn.example.com/keynote.png', position: 1 };
const ASSET: CreativeAssetUploadResult = { id: 'asset-1', mimeType: 'image/png', byteSize: 10, checksum: 'c0ffee', created: true };
const DRIVE_DOWNLOAD = 'https://drive.google.com/uc?export=download&id=1aB_cD-eF9gH0iJkLmNoPqRsTuVwXyZ';

describe('NewsletterBodyImagesComponent', () => {
  let fixture: ComponentFixture<NewsletterBodyImagesComponent>;
  let component: NewsletterBodyImagesComponent;
  let upload: ReturnType<typeof vi.fn>;
  let service: { uploadCreativeAsset: typeof upload; forgetCreativeAssetUpload: ReturnType<typeof vi.fn>; cancelCreativeAssetUpload: ReturnType<typeof vi.fn> };
  let emitted: NewsletterBodyImageChoice[][];

  const build = async (previous: AudienceContentImage[], noteLinks: string[] = [], available: boolean | null = true): Promise<void> => {
    TestBed.resetTestingModule();
    upload = vi.fn((): Observable<CreativeAssetUploadResult> => of(ASSET));
    service = { uploadCreativeAsset: upload, forgetCreativeAssetUpload: vi.fn(), cancelCreativeAssetUpload: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [NewsletterBodyImagesComponent],
      providers: [{ provide: CampaignService, useValue: service }],
    }).compileComponents();
    fixture = TestBed.createComponent(NewsletterBodyImagesComponent);
    component = fixture.componentInstance;
    emitted = [];
    component.choicesChange.subscribe((choices) => emitted.push(choices));
    fixture.componentRef.setInput('previous', previous);
    fixture.componentRef.setInput('noteLinks', noteLinks);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('available', available);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const text = (testId: string): string => q(testId)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const slots = (): NewsletterBodyImageSlotComponent[] =>
    fixture.debugElement.queryAll(By.directive(NewsletterBodyImageSlotComponent)).map((el) => el.componentInstance as NewsletterBodyImageSlotComponent);
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const pick = (slot: NewsletterBodyImageSlotComponent, file: File): void => {
    slot['onFilePicked']({ target: { files: [file], value: 'C:\\fakepath\\x' } } as unknown as Event);
  };
  const png = (name = 'team.png', type = 'image/png'): File => new File([new Uint8Array(16)], name, { type });

  beforeEach(async () => {
    await build([TEAM, KEYNOTE]);
  });

  it('mounts one slot per previous image, keeps each by default, and prefills its alt text and link', () => {
    expect(slots().map((slot) => slot.slot())).toEqual([1, 2]);
    expect(component.choiceList()).toEqual([
      expect.objectContaining({ slot: 1, mode: 'keep', ready: true, previewUrl: TEAM.src, previewName: 'The team', previous: TEAM }),
      // Not on a HubSpot host: named rather than loaded.
      expect.objectContaining({ slot: 2, mode: 'keep', ready: true, previewUrl: '', previewName: 'keynote.png', previous: KEYNOTE }),
    ]);
    expect((q('campaigns-newsletter-image-1-thumbnail') as HTMLImageElement | null)?.getAttribute('src')).toBe(TEAM.src);
    expect(q('campaigns-newsletter-image-2-thumbnail')).toBeNull();
    expect(text('campaigns-newsletter-image-1-previous')).toContain('Marked in the draft as [Image 1]');
    expect(slots()[0].form.controls.alt.value).toBe('The team');
    expect(slots()[0].form.controls.link.value).toBe('https://acme.example/team');
    expect(q('campaigns-newsletter-image-1-details'), 'alt and link are not asked while the previous image is kept').toBeNull();
    expect(q('campaigns-newsletter-image-1-notes'), 'no image link in the notes, no such choice').toBeNull();
  });

  it('offers the notes’ image links to the slots in order, chosen until the operator says otherwise, and adds a slot for a link past the previous images', async () => {
    await build([TEAM], ['https://cdn.example.com/one.png', DRIVE_DOWNLOAD]);
    expect(slots().map((slot) => slot.slot())).toEqual([1, 2]);
    expect(component.choiceList()).toEqual([
      expect.objectContaining({
        slot: 1,
        mode: 'notes',
        imageUrl: 'https://cdn.example.com/one.png',
        ready: true,
        alt: 'The team',
        previewName: 'cdn.example.com',
      }),
      // A Drive file is offered but not chosen: its link cannot say it is an image.
      expect.objectContaining({ slot: 2, mode: 'keep', ready: true }),
    ]);
    expect(q('campaigns-newsletter-image-2-notes'), 'the Drive file is still offered').not.toBeNull();
    slots()[1].form.controls.mode.markAsDirty();
    slots()[1].form.controls.mode.setValue('notes');
    await settle();
    expect(component.choiceList()[1]).toMatchObject({ slot: 2, mode: 'notes', imageUrl: DRIVE_DOWNLOAD, ready: true, previewName: 'drive.google.com' });
    expect(component.choiceList()[1].previous, 'a slot the notes add has no previous image').toBeUndefined();
    expect(text('campaigns-newsletter-image-1-note-link')).toContain('Image from cdn.example.com');
    expect(text('campaigns-newsletter-image-2-note-link')).toContain('Anyone with the link');
    expect(text('campaigns-newsletter-image-2-previous')).toContain('added after the content');

    // The operator keeps the previous image instead; a later notes change does not undo that.
    slots()[0].form.controls.mode.markAsDirty();
    slots()[0].form.controls.mode.setValue('keep');
    await settle();
    expect(component.choiceList()[0]).toMatchObject({ mode: 'keep', ready: true });
    fixture.componentRef.setInput('noteLinks', ['https://cdn.example.com/other.png', DRIVE_DOWNLOAD]);
    await settle();
    expect(component.choiceList()[0].mode).toBe('keep');

    // A link that leaves the notes takes its slot and its choice with it.
    fixture.componentRef.setInput('noteLinks', []);
    await settle();
    expect(slots().map((slot) => slot.slot())).toEqual([1]);
    expect(component.choiceList().map((choice) => choice.slot)).toEqual([1]);
    expect(emitted.at(-1)?.map((choice) => choice.slot)).toEqual([1]);
  });

  it('uploads a slot’s image under its own owner and reports the stored asset, and forgets it on Remove', async () => {
    const [first, second] = slots();
    first.form.controls.mode.setValue('upload');
    second.form.controls.mode.setValue('upload');
    await settle();
    expect(
      component.choiceList().map((choice) => choice.ready),
      'nothing uploaded yet'
    ).toEqual([false, false]);

    pick(first, png());
    pick(second, png('keynote.png'));
    await settle();
    expect(
      upload.mock.calls.map((call) => call[3]),
      'each slot is its own owner, so the second pick does not abort the first'
    ).toEqual(['hubspot-image-1', 'hubspot-image-2']);
    expect(component.choiceList()).toEqual([
      expect.objectContaining({
        slot: 1,
        mode: 'upload',
        assetId: 'asset-1',
        ready: true,
        previewName: 'team.png',
        alt: 'The team',
        link: 'https://acme.example/team',
      }),
      expect.objectContaining({ slot: 2, mode: 'upload', assetId: 'asset-1', ready: true, previewName: 'keynote.png' }),
    ]);
    expect(service.forgetCreativeAssetUpload).toHaveBeenCalledWith('hubspot-image-1', expect.anything());

    q('campaigns-newsletter-image-1-remove')?.querySelector('button')?.click();
    await settle();
    expect(service.cancelCreativeAssetUpload).toHaveBeenCalledWith('hubspot-image-1');
    expect(component.choiceList()[0]).toMatchObject({ mode: 'upload', assetId: '', ready: false });
  });

  it('reports an upload that is refused, in the server’s words, and one that is not an image', async () => {
    const [first] = slots();
    first.form.controls.mode.setValue('upload');
    upload.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403, error: { message: 'Image uploads are off for this project.' } })));
    pick(first, png());
    await settle();
    expect(text('campaigns-newsletter-image-1-upload-error')).toBe('Image uploads are off for this project.');
    expect(component.choiceList()[0].ready).toBe(false);
    // The preview reads the choice: a refused file is neither pictured nor named there.
    expect(component.choiceList()[0]).toMatchObject({ mode: 'upload', assetId: '', previewUrl: '', previewName: '' });

    pick(first, png('notes.pdf', 'application/pdf'));
    await settle();
    expect(text('campaigns-newsletter-image-1-upload-error')).toBe('Choose a PNG or JPEG image.');
    expect(upload, 'a file of the wrong type is refused before any request').toHaveBeenCalledTimes(1);
  });

  it('stays unready while an upload is in flight, and takes a pasted link in its download form', async () => {
    const pending = new Subject<CreativeAssetUploadResult>();
    upload.mockReturnValueOnce(pending.asObservable());
    const [first, second] = slots();
    first.form.controls.mode.setValue('upload');
    pick(first, png());
    await settle();
    expect(text('campaigns-newsletter-image-1-uploading')).toContain('Uploading team.png');
    expect(component.choiceList()[0].ready).toBe(false);
    pending.next(ASSET);
    pending.complete();
    await settle();
    expect(component.choiceList()[0]).toMatchObject({ assetId: 'asset-1', ready: true });

    second.form.controls.mode.setValue('link');
    second.form.controls.url.setValue('https://drive.google.com/file/d/1aB_cD-eF9gH0iJkLmNoPqRsTuVwXyZ/view?usp=sharing');
    await settle();
    expect(component.choiceList()[1]).toMatchObject({ mode: 'link', imageUrl: DRIVE_DOWNLOAD, ready: true, previewUrl: '', previewName: 'drive.google.com' });
    second.form.controls.url.setValue('keynote.png');
    await settle();
    expect(component.choiceList()[1].ready).toBe(false);
    expect(q('campaigns-newsletter-image-2-url-invalid')).not.toBeNull();
  });

  it('focuses the first slot’s chosen mode when the page asks for it', () => {
    component.focus();
    const active = document.activeElement as HTMLInputElement | null;
    expect(active?.tagName).toBe('INPUT');
    expect(active?.id, 'the radio of the chosen mode, by the id the slot gives it').toBe('newsletter-image-1-keep');
  });

  it('never puts a Drive file from the notes, a PDF agenda say, in place of the previous image on its own', async () => {
    const pdf = 'https://drive.google.com/file/d/1PdFaGeNdA_0123456789abcdefghijk/view?usp=sharing';
    await build([TEAM], [pdf]);
    expect(component.choiceList()[0]).toMatchObject({ slot: 1, mode: 'keep', ready: true, previous: TEAM });
    expect(text('campaigns-newsletter-image-1-note-link')).toContain('choose it only if it is one');
  });

  it('cancels a slot’s upload still running when the slot goes away, and only then', async () => {
    const pending = new Subject<CreativeAssetUploadResult>();
    await build([TEAM, KEYNOTE]);
    upload.mockReturnValue(pending.asObservable());
    const [first] = slots();
    first.form.controls.mode.setValue('upload');
    await settle();
    pick(first, png());
    fixture.destroy();
    expect(service.cancelCreativeAssetUpload).toHaveBeenCalledWith('hubspot-image-1');
    expect(service.cancelCreativeAssetUpload, 'a slot with no upload running cancels nothing').toHaveBeenCalledTimes(1);
  });

  it('says how to get a slot when the previous issue has no images and the notes name none', async () => {
    await build([]);
    expect(slots()).toEqual([]);
    expect(component.choiceList()).toEqual([]);
    expect(text('campaigns-newsletter-images-none')).toContain('Add an image link to the notes');
  });
});
