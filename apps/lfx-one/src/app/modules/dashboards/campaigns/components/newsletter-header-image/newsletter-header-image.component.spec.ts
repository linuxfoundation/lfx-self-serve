// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CREATIVE_ASSET_MAX_BYTES, CREATIVE_ASSET_TOO_LARGE_MESSAGE } from '@lfx-one/shared/constants';
import type { AudienceHeaderImage, CreativeAssetUploadResult, NewsletterHeaderImageChoice, NewsletterHeaderImageMode } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NewsletterHeaderImageComponent } from './newsletter-header-image.component';

const PREVIOUS: AudienceHeaderImage = {
  src: 'https://f.hubspotusercontent10.net/hubfs/1/acme-header.png',
  alt: 'Acme Foundation',
  link: 'https://acme.example/',
};
const ASSET: CreativeAssetUploadResult = { id: 'asset-1', mimeType: 'image/png', byteSize: 10, checksum: 'c0ffee', created: true };
const DRIVE_SHARE = 'https://drive.google.com/file/d/1aB_cD-eF9gH0iJkLmNoPqRsTuVwXyZ/view?usp=sharing';
const DRIVE_DOWNLOAD = 'https://drive.google.com/uc?export=download&id=1aB_cD-eF9gH0iJkLmNoPqRsTuVwXyZ';

describe('NewsletterHeaderImageComponent', () => {
  let fixture: ComponentFixture<NewsletterHeaderImageComponent>;
  let component: NewsletterHeaderImageComponent;
  let upload: ReturnType<typeof vi.fn>;
  let service: { uploadCreativeAsset: typeof upload; forgetCreativeAssetUpload: ReturnType<typeof vi.fn>; cancelCreativeAssetUpload: ReturnType<typeof vi.fn> };
  let emitted: NewsletterHeaderImageChoice[];

  const build = async (previous: AudienceHeaderImage | null = PREVIOUS, available: boolean | null = true, briefId = 'b-1'): Promise<void> => {
    TestBed.resetTestingModule();
    upload = vi.fn((): Observable<CreativeAssetUploadResult> => of(ASSET));
    service = { uploadCreativeAsset: upload, forgetCreativeAssetUpload: vi.fn(), cancelCreativeAssetUpload: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [NewsletterHeaderImageComponent],
      providers: [{ provide: CampaignService, useValue: service }],
    }).compileComponents();
    fixture = TestBed.createComponent(NewsletterHeaderImageComponent);
    component = fixture.componentInstance;
    emitted = [];
    component.choiceChange.subscribe((choice) => emitted.push(choice));
    fixture.componentRef.setInput('previous', previous);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', briefId);
    fixture.componentRef.setInput('available', available);
    fixture.detectChanges();
  };

  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const text = (testId: string): string => q(testId)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const setMode = (mode: NewsletterHeaderImageMode): void => {
    component.form.controls.mode.setValue(mode);
    fixture.detectChanges();
  };
  const setUrl = (url: string): void => {
    component.form.controls.url.setValue(url);
    fixture.detectChanges();
  };
  const pick = (file: File): void => {
    component['onFilePicked']({ target: { files: [file], value: 'C:\\fakepath\\x' } } as unknown as Event);
    fixture.detectChanges();
  };
  const png = (name = 'november.png', type = 'image/png'): File => new File([new Uint8Array(16)], name, { type });

  beforeEach(async () => {
    await build();
  });

  it('keeps the previous header by default, shows it, and prefills its alt text and link', () => {
    expect(component.choice()).toEqual({
      mode: 'keep',
      assetId: '',
      imageUrl: '',
      alt: '',
      link: '',
      ready: true,
      previewUrl: PREVIOUS.src,
      previewName: 'Acme Foundation',
    });
    const thumbnail = q('campaigns-newsletter-header-thumbnail') as HTMLImageElement | null;
    expect(thumbnail?.getAttribute('src'), 'a HubSpot-hosted header is shown as a picture').toBe(PREVIOUS.src);
    expect(text('campaigns-newsletter-header-previous')).toBe('Acme Foundation');
    expect(q('campaigns-newsletter-header-details'), 'alt and link are not asked while the previous header is kept').toBeNull();
    expect(component.form.controls.alt.value).toBe('Acme Foundation');
    expect(component.form.controls.link.value).toBe('https://acme.example/');
  });

  it('names a header on another host instead of loading it', async () => {
    await build({ src: 'https://cdn.example.com/banners/october%20issue.png' });
    expect(q('campaigns-newsletter-header-thumbnail'), 'an arbitrary host must not be fetched by the browser').toBeNull();
    expect(text('campaigns-newsletter-header-previous')).toBe('october issue.png');
    expect(component.choice()).toMatchObject({ previewUrl: '', previewName: 'october issue.png' });
  });

  it('says the previous header is kept as it is when none is known', async () => {
    await build(null);
    expect(text('campaigns-newsletter-header-previous')).toContain('as it is');
    expect(component.form.controls.alt.value).toBe('');
  });

  it('turns a Google Drive share link into its download form and reports it ready, with the prefilled alt text and link', () => {
    setMode('link');
    setUrl(DRIVE_SHARE);
    expect(component.choice()).toEqual({
      mode: 'link',
      assetId: '',
      imageUrl: DRIVE_DOWNLOAD,
      alt: 'Acme Foundation',
      link: 'https://acme.example/',
      ready: true,
      // Drive is not a host the preview loads from: the link is named, by its host.
      previewUrl: '',
      previewName: 'drive.google.com',
    });
    expect(text('campaigns-newsletter-header-drive-note')).toContain('Anyone with the link');
    expect(q('campaigns-newsletter-header-details')).not.toBeNull();
  });

  it.each([
    ['a HubSpot content host', 'https://f.hubspotusercontent10.net/hubfs/1/header.png', 'https://f.hubspotusercontent10.net/hubfs/1/header.png'],
    ['a Foundation event host', 'https://events.linuxfoundation.org/wp-content/header.png', 'https://events.linuxfoundation.org/wp-content/header.png'],
    ['any other host, which is named instead', 'https://cdn.example.com/header.png', ''],
    ['a plain http link, even on a trusted host', 'http://events.linuxfoundation.org/header.png', ''],
  ])('lets the preview load a linked image only from %s', (_label, url, previewUrl) => {
    setMode('link');
    setUrl(url);
    expect(component.choice()).toMatchObject({ ready: true, previewUrl, previewName: new URL(url).host });
  });

  it('is not ready on a link that is not an http(s) URL, and says so once something is typed', () => {
    setMode('link');
    expect(component.choice().ready).toBe(false);
    expect(q('campaigns-newsletter-header-url-invalid'), 'an empty field is not yet a mistake').toBeNull();
    setUrl('header.png');
    expect(component.choice().ready).toBe(false);
    expect(q('campaigns-newsletter-header-url-invalid')).not.toBeNull();
    setUrl('https://cdn.example.com/header.png');
    expect(component.choice()).toMatchObject({ imageUrl: 'https://cdn.example.com/header.png', ready: true });
  });

  it('uploads a picked image under the hubspot owner and reports the stored asset', () => {
    setMode('upload');
    expect(component.choice().ready, 'nothing is uploaded yet').toBe(false);
    const file = png();
    pick(file);
    expect(upload).toHaveBeenCalledWith(file, 'tlf', 'b-1', 'hubspot');
    expect(service.forgetCreativeAssetUpload).toHaveBeenCalledWith('hubspot', expect.anything());
    expect(component.choice()).toEqual({
      mode: 'upload',
      assetId: 'asset-1',
      imageUrl: '',
      alt: 'Acme Foundation',
      link: 'https://acme.example/',
      ready: true,
      // The runtime's own object URL; what is done with it is pinned under "picturing the picked file".
      previewUrl: expect.stringMatching(/^blob:/) as unknown as string,
      previewName: 'november.png',
    });
    expect(text('campaigns-newsletter-header-asset')).toContain('november.png');
    expect(q('campaigns-newsletter-header-file'), 'the picker gives way to the stored file').toBeNull();

    (q('campaigns-newsletter-header-remove') as HTMLElement).querySelector('button')?.click();
    fixture.detectChanges();
    expect(service.cancelCreativeAssetUpload).toHaveBeenCalledWith('hubspot');
    expect(component.choice().ready).toBe(false);
    expect(q('campaigns-newsletter-header-file')).not.toBeNull();
  });

  it('shows the upload in progress and holds the picker until it answers', () => {
    const pending = new Subject<CreativeAssetUploadResult>();
    upload.mockReturnValue(pending);
    setMode('upload');
    pick(png());
    expect(text('campaigns-newsletter-header-uploading')).toContain('november.png');
    expect((q('campaigns-newsletter-header-file') as HTMLInputElement).disabled).toBe(true);
    expect(component.choice().ready).toBe(false);
    pending.next(ASSET);
    pending.complete();
    fixture.detectChanges();
    expect(component.choice()).toMatchObject({ assetId: 'asset-1', ready: true });
  });

  it('refuses a file that is not a PNG or JPEG, or is too large, without uploading', () => {
    setMode('upload');
    pick(png('banner.gif', 'image/gif'));
    expect(text('campaigns-newsletter-header-upload-error')).toBe('Choose a PNG or JPEG image.');
    const big = png();
    Object.defineProperty(big, 'size', { value: CREATIVE_ASSET_MAX_BYTES + 1 });
    pick(big);
    expect(text('campaigns-newsletter-header-upload-error')).toBe(CREATIVE_ASSET_TOO_LARGE_MESSAGE);
    expect(upload).not.toHaveBeenCalled();
    expect(component.choice().ready).toBe(false);
  });

  it('reports a failed upload and lets the operator pick again', () => {
    upload.mockReturnValue(throwError(() => new Error('boom')));
    setMode('upload');
    pick(png());
    expect(text('campaigns-newsletter-header-upload-error')).toBe('The image could not be uploaded. Try again.');
    expect(service.forgetCreativeAssetUpload).toHaveBeenCalledWith('hubspot', expect.anything());
    expect((q('campaigns-newsletter-header-file') as HTMLInputElement).disabled).toBe(false);
    expect(component.choice().ready).toBe(false);
    // The preview reads the choice: a file that failed is neither pictured nor named there.
    expect(component.choice()).toMatchObject({ mode: 'upload', assetId: '', previewUrl: '', previewName: '' });
  });

  it.each([
    ['the capability is not known yet', null, 'b-1', 'once this deployment'],
    ['uploads are not available', false, 'b-1', 'not available here'],
    ['the brief is not saved yet', true, '', 'still being saved'],
  ])('holds the picker while %s', async (_label, available, briefId, hint) => {
    await build(PREVIOUS, available as boolean | null, briefId);
    setMode('upload');
    expect((q('campaigns-newsletter-header-file') as HTMLInputElement).disabled).toBe(true);
    expect(text('campaigns-newsletter-header-upload-hint')).toContain(hint);
  });

  /**
   * The picked file is pictured from the browser's own copy (a `blob:` URL), before the upload
   * answers and after, and that reference is released when the file is dropped or the control
   * goes away. jsdom implements neither call, so they are installed for the test and removed after.
   */
  describe('picturing the picked file', () => {
    const urlApi = URL as unknown as { createObjectURL?: (blob: Blob) => string; revokeObjectURL?: (url: string) => void };
    let original: { create: typeof urlApi.createObjectURL; revoke: typeof urlApi.revokeObjectURL };
    let created: Blob[];
    let revoked: string[];

    beforeEach(() => {
      original = { create: urlApi.createObjectURL, revoke: urlApi.revokeObjectURL };
      created = [];
      revoked = [];
      urlApi.createObjectURL = (blob: Blob) => {
        created.push(blob);
        return `blob:header-${created.length}`;
      };
      urlApi.revokeObjectURL = (url: string) => {
        revoked.push(url);
      };
    });

    afterEach(() => {
      urlApi.createObjectURL = original.create;
      urlApi.revokeObjectURL = original.revoke;
    });

    it('shows the file as soon as it is picked, and releases it when removed', () => {
      const pending = new Subject<CreativeAssetUploadResult>();
      upload.mockReturnValue(pending);
      setMode('upload');
      const file = png();
      pick(file);
      expect(created).toEqual([file]);
      expect(component.choice()).toMatchObject({ ready: false, previewUrl: 'blob:header-1', previewName: 'november.png' });

      pending.next(ASSET);
      pending.complete();
      fixture.detectChanges();
      expect(component.choice()).toMatchObject({ ready: true, previewUrl: 'blob:header-1' });
      expect((q('campaigns-newsletter-header-asset-thumbnail') as HTMLImageElement | null)?.getAttribute('src')).toBe('blob:header-1');

      (q('campaigns-newsletter-header-remove') as HTMLElement).querySelector('button')?.click();
      fixture.detectChanges();
      expect(revoked).toEqual(['blob:header-1']);
      expect(component.choice().previewUrl).toBe('');
      expect(q('campaigns-newsletter-header-asset-thumbnail')).toBeNull();
    });

    it('releases the picture of a file that is picked again, and on destroy', () => {
      setMode('upload');
      pick(png());
      pick(png('december.png'));
      expect(revoked).toEqual(['blob:header-1']);
      expect(component.choice().previewUrl).toBe('blob:header-2');

      fixture.destroy();
      expect(revoked).toEqual(['blob:header-1', 'blob:header-2']);
    });

    it('does not keep a picture of a file it refused', () => {
      setMode('upload');
      pick(png('banner.gif', 'image/gif'));
      expect(created).toEqual([]);
      expect(component.choice().previewUrl).toBe('');
    });
  });

  it('focuses the chosen mode when the page asks for it', () => {
    setMode('link');
    component.focus();
    const active = document.activeElement as HTMLInputElement | null;
    expect(active?.tagName).toBe('INPUT');
    expect(active?.id, 'the radio of the chosen mode, by the id the control gives it').toBe('newsletter-header-link');
  });

  it('emits every change of the choice', async () => {
    setMode('link');
    setUrl('https://cdn.example.com/header.png');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(emitted.at(-1)).toEqual(component.choice());
    expect(emitted.at(-1)).toMatchObject({ mode: 'link', ready: true });
  });
});
