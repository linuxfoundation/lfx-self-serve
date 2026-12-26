// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ProjectContextService } from '@services/project-context.service';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SiteHealthComponent } from './site-health.component';

const LIST = '/marketing-os/api/site-health?project=tlf';

describe('SiteHealthComponent', () => {
  const selectedFoundation = signal<{ slug: string } | null>(null);
  let fixture: ComponentFixture<SiteHealthComponent>;
  let http: HttpTestingController;

  const shown = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="site-health-${id}"]`);

  const answer = async (status: number): Promise<void> => {
    http.expectOne(LIST).flush({}, { status, statusText: 'status' });
    await fixture.whenStable();
  };

  const showTab = async (): Promise<void> => {
    document.dispatchEvent(new Event('visibilitychange'));
    await fixture.whenStable();
  };

  beforeEach(async () => {
    selectedFoundation.set({ slug: 'tlf' });
    TestBed.configureTestingModule({
      imports: [SiteHealthComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: ProjectContextService, useValue: { selectedFoundation } }],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SiteHealthComponent);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  it('shows the frame only after the server allows it', async () => {
    expect(shown('loading')).not.toBeNull();
    expect(shown('frame')).toBeNull();

    const request = http.expectOne(LIST);
    expect(request.request.headers.get('X-MOS-Request')).toBe('1');
    request.flush({});
    await fixture.whenStable();

    expect(shown('frame')?.getAttribute('src')).toBe('/marketing-os/site-health?project=tlf');
    expect(shown('frame')?.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin allow-downloads');
  });

  it.each([
    [401, 'signed-out'],
    [403, 'denied'],
    [404, 'denied'],
    [503, 'unavailable'],
  ])('explains a %i without a frame', async (status, state) => {
    await answer(status);

    expect(shown(state)).not.toBeNull();
    expect(shown('frame')).toBeNull();
  });

  it('explains a lost connection', async () => {
    http.expectOne(LIST).error(new ProgressEvent('error'));
    await fixture.whenStable();

    expect(shown('unavailable')).not.toBeNull();
  });

  it('tries again on request', async () => {
    await answer(503);
    shown('unavailable')?.querySelector('button')?.click();
    await fixture.whenStable();
    await answer(200);

    expect(shown('frame')).not.toBeNull();
  });

  it('removes the frame when the tab returns after access was revoked', async () => {
    await answer(200);
    await showTab();
    await answer(403);

    expect(shown('frame')).toBeNull();
    expect(shown('denied')).not.toBeNull();
  });

  it('keeps the same frame when a recheck succeeds or gets no answer', async () => {
    await answer(200);
    const frame = shown('frame');
    for (const status of [200, 503]) {
      await showTab();
      await answer(status);
      expect(shown('frame')).toBe(frame);
    }
  });

  it('removes the frame when another foundation is selected', async () => {
    await answer(200);
    selectedFoundation.set({ slug: 'acme-foundation' });
    await fixture.whenStable();

    expect(shown('frame')).toBeNull();
    expect(shown('other-project')).not.toBeNull();
  });
});
