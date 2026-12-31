// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MarketingOsSession } from '@lfx-one/shared/interfaces';
import { MarketingOsService } from '@services/marketing-os.service';
import { beforeEach, describe, expect, it } from 'vitest';

import { MarketingOsFilesPreviewComponent } from './marketing-os-files-preview.component';

describe('MarketingOsFilesPreviewComponent', () => {
  const session = signal<Partial<MarketingOsSession> | null>(null);
  let harness: RouterTestingHarness;

  const root = () => harness.routeNativeElement as HTMLElement;
  const find = (id: string) => root().querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const href = (id: string) => find(id)?.querySelector('a')?.getAttribute('href');
  const show = async () => {
    harness = await RouterTestingHarness.create('/marketing-os/files?project=example');
    await harness.fixture.whenStable();
  };

  beforeEach(() => {
    session.set({ features: { brand: true } });
    // The session is the only part of the service these pages may use: any request would throw here.
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'marketing-os', children: [{ path: 'files', component: MarketingOsFilesPreviewComponent }] }]),
        { provide: MarketingOsService, useValue: { session } },
      ],
    });
  });

  it('says what Files will hold, and links to the pages that already work', async () => {
    await show();
    expect(root().querySelector('h1')?.textContent).toBe('Files');
    expect(find('marketing-os-files-status')?.textContent).toContain('Preview · Coming in Phase 3');
    expect(find('marketing-os-files-empty')?.textContent).toContain('PDF or Markdown');
    expect(href('marketing-os-files-brand-manager')).toBe('/marketing-os/spaces/brand-manager?project=example');
    expect(href('marketing-os-files-chat')).toBe('/marketing-os/chat?project=example');
    expect(root().querySelector('input, form')).toBeNull();
  });

  it('leaves Brand Manager out where the project has no Brand Book', async () => {
    session.set({ features: { brand: false } });
    await show();
    expect(find('marketing-os-files-brand-manager')).toBeNull();
    expect(find('marketing-os-files-empty')?.textContent).not.toContain('PDF');
  });
});
