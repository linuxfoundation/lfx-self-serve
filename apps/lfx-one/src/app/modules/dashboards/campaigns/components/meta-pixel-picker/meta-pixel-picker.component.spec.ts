// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { META_PIXEL_ID_REQUIRED, META_PIXEL_PICKER_REASONS } from '@lfx-one/shared/constants';
import type { MetaPixelsResult } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MetaPixelPickerComponent } from './meta-pixel-picker.component';

const PIXELS: MetaPixelsResult = { accountId: 'act_1', pixels: [{ id: '111', name: 'Events site', lastFiredTime: '2026-12-01T17:30:00Z' }], pixelCount: 1 };

// The rules (labels, the held unlisted id, which failures fall back and why) are tested in campaign-meta-pixels.utils.spec.ts;
// this spec only checks the wiring: the read reaches the select, a pick reaches the model, and a refused read offers the
// typed box.
describe('MetaPixelPickerComponent', () => {
  let fixture: ComponentFixture<MetaPixelPickerComponent>;
  let getMetaPixels: ReturnType<typeof vi.fn<(slug: string) => Observable<MetaPixelsResult>>>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const emit = (testId: string, event: string, value: unknown): void => {
    fixture.debugElement.query(By.css(`[data-testid="${testId}"]`)).triggerEventHandler(event, value);
    fixture.detectChanges();
  };

  function render(): void {
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('pixelId', '');
    fixture.detectChanges();
  }

  beforeEach(async () => {
    getMetaPixels = vi.fn(() => of(PIXELS));
    await TestBed.configureTestingModule({
      imports: [MetaPixelPickerComponent],
      providers: [{ provide: CampaignService, useValue: { getMetaPixels } }],
    }).compileComponents();
    fixture = TestBed.createComponent(MetaPixelPickerComponent);
  });

  it("reads the project's pixels and sets the model to the picked one", () => {
    render();

    expect(getMetaPixels).toHaveBeenCalledWith('tlf');
    emit('meta-pixel-picker-select', 'valueChange', '111');
    expect(fixture.componentInstance.pixelId()).toBe('111');
  });

  it('offers the typed box, with why kept beside the required-ID error, when the list is refused', () => {
    getMetaPixels.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fixture.componentRef.setInput('valid', false);
    render();

    expect(query('meta-pixel-picker-select')).toBeNull();
    expect(query('meta-pixel-picker-note')?.textContent).toContain(META_PIXEL_PICKER_REASONS.restricted);
    expect(query('meta-pixel-picker-id')?.textContent).toContain(META_PIXEL_ID_REQUIRED);
    emit('meta-pixel-picker-id', 'valueChange', '222');
    expect(fixture.componentInstance.pixelId()).toBe('222');
  });
});
