// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MarketingOsSession } from '@lfx-one/shared/interfaces';
import { MarketingOsService } from '@services/marketing-os.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsFilesComponent } from './marketing-os-files.component';

describe('MarketingOsFilesComponent', () => {
  const sample = {
    id: '7dd855ee-9d4d-43cc-8b21-00b7ca12182d',
    name: 'Release notes.md',
    contentType: 'text/markdown',
    sizeBytes: 340,
    createdAt: '2026-12-30T00:00:00Z',
    source: 'generated',
  };
  const session = signal<Partial<MarketingOsSession>>({});
  const generation = signal(1);
  const get = vi.fn();
  const uploadFile = vi.fn();
  const downloadFile = vi.fn();
  let harness: RouterTestingHarness;
  const root = () => harness.routeNativeElement as HTMLElement;
  const find = (key: string) => root().querySelector<HTMLElement>(`[data-testid="${key}"]`);
  const show = async () => {
    harness = await RouterTestingHarness.create('/marketing-os/files?project=example');
    await harness.fixture.whenStable();
  };
  const press = async (id: string) => {
    find(id)?.querySelector('button')?.click();
    await harness.fixture.whenStable();
  };
  const choose = async (file: File) => {
    const input = find('mos-file-input') as HTMLInputElement;
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));
    await harness.fixture.whenStable();
  };

  beforeEach(() => {
    vi.resetAllMocks();
    session.set({ role: 'marketing_admin', features: { files: true } });
    get.mockReturnValue(of({ files: [sample], canUpload: true }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'marketing-os', children: [{ path: 'files', component: MarketingOsFilesComponent }] }]),
        { provide: MarketingOsService, useValue: { session, generation, get, uploadFile, downloadFile, failure: (error: unknown) => error } },
      ],
    });
  });

  it('shows only granted links and does not request private data when disabled', async () => {
    session.set({ features: { brand: true, documents: true } });
    await show();
    expect(get).not.toHaveBeenCalled();
    expect(find('marketing-os-files-preview')).not.toBeNull();
    expect(find('marketing-os-files-brand-manager')?.querySelector('a')?.getAttribute('href')).toBe('/marketing-os/spaces/brand-manager?project=example');
    expect(find('mos-documents')?.querySelector('a')?.getAttribute('href')).toBe('/marketing-os/artifacts?project=example');
    expect(find('mos-file-input')).toBeNull();
  });

  it('opens only the collections allowed for a manager with a presentation grant', async () => {
    const features = { brandDecks: true, creativeWork: true, documents: false };
    session.set({ role: 'marketing_admin', features });
    await show();
    expect(find('mos-documents')?.textContent).toContain('Open presentations');
    expect(find('mos-documents')?.querySelector('a')?.getAttribute('href')).toBe('/marketing-os/artifacts?project=example');
    session.set({ role: 'admin', features: { ...features, documents: true } });
    await harness.fixture.whenStable();
    expect(find('mos-documents')?.textContent).toContain('Documents and presentations');
    session.set({ role: 'viewer', features });
    await harness.fixture.whenStable();
    expect(find('mos-documents')).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });

  it('uses a file ID for inert previews, and discards the preview on a refused download', async () => {
    session.set({ role: 'viewer', features: { files: true } });
    await show();
    expect(find('mos-files-list')?.textContent).toContain(sample.name);
    expect(find('mos-file-input')).toBeNull();
    get.mockReturnValueOnce(of({ parts: [{ text: '<a href="/foreign">do not open</a>' }], truncated: true }));
    await press('mos-file-read');
    expect(get).toHaveBeenCalledWith(`/files/${sample.id}/text`);
    expect(find('mos-file-text')?.querySelector('a')).toBeNull();
    expect(find('mos-file-text')?.textContent).toContain('do not open');
    const masked = find('mos-file-text')?.closest('[data-dd-privacy="mask"]');
    expect(masked?.getAttribute('data-dd-action-name')).toBe('Marketing OS files');
    expect(find('mos-file-text')?.textContent).toContain('Download the file to read the rest');
    downloadFile.mockReturnValueOnce(throwError(() => ({ status: 403 })));
    await press('mos-file-download');
    expect(downloadFile).toHaveBeenCalledWith(sample.id);
    expect(find('mos-file-text')).toBeNull();
    expect(root().textContent).toContain('Couldn’t download');
  });

  it('drops a late answer when project access changes', async () => {
    const first = new Subject<unknown>();
    get.mockReturnValueOnce(first).mockReturnValueOnce(of({ files: [], canUpload: false }));
    await show();
    expect(root().textContent).toContain('Loading files');
    generation.update((id) => id + 1);
    await harness.fixture.whenStable();
    first.next({ files: [sample], canUpload: true });
    await harness.fixture.whenStable();
    expect(root().textContent).not.toContain(sample.name);
    expect(find('marketing-os-files-empty')).not.toBeNull();
    expect(find('mos-file-input')).toBeNull();
  });

  it('only submits a supported file after confirmation and reuses the request key after an uncertain answer', async () => {
    await show();
    await choose(new File(['x'], 'test.exe'));
    expect(find('mos-file-upload')).toBeNull();
    expect(uploadFile).not.toHaveBeenCalled();
    await choose(new File(['x'], 'test.md', { type: 'text/plain' }));
    expect(uploadFile).not.toHaveBeenCalled();
    uploadFile.mockReturnValueOnce(throwError(() => ({ status: 0, message: 'Try again.' }))).mockReturnValueOnce(of({ file: sample }));
    await press('mos-file-upload');
    expect(root().textContent).toContain('Try again.');
    await press('mos-file-upload');
    expect(uploadFile).toHaveBeenCalledTimes(2);
    expect(uploadFile.mock.calls[0]![0].type).toBe('text/markdown');
    expect(uploadFile.mock.calls[0]![1]).toBeTruthy();
    expect(uploadFile.mock.calls[1]![1]).toBe(uploadFile.mock.calls[0]![1]);
    expect(root().querySelectorAll('lfx-marketing-os-file-row')).toHaveLength(1);
    expect(find('mos-file-upload')).toBeNull();
  });
});
