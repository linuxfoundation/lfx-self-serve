// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE } from '@lfx-one/shared/constants';
import { CampaignService } from '@services/campaign.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AudienceDemographicsComponent } from './audience-demographics.component';

describe('AudienceDemographicsComponent', () => {
  let fixture: ComponentFixture<AudienceDemographicsComponent>;
  const getAudience = vi.fn();

  beforeEach(async () => {
    getAudience.mockReset();
    await TestBed.configureTestingModule({
      imports: [AudienceDemographicsComponent],
      providers: [provideNoopAnimations(), { provide: CampaignService, useValue: { getAudience } }],
    }).compileComponents();
  });

  // Two detectChanges: the load is driven by a `toObservable` on the inputs, which flushes on the
  // FIRST cycle -- so the response only lands in the view on the second.
  async function render(): Promise<void> {
    fixture = TestBed.createComponent(AudienceDemographicsComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('days', 30);
    // Three cycles: `toObservable` is created in the CONSTRUCTOR and emits on the first flush,
    // the service call resolves on the microtask queue, and the view renders on the next cycle.
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('shows the empty state for a valid response with no buckets', async () => {
    // Copilot: `hasData` was `!!this.data()`, and the cutover returns a VALID
    // `{ age: [], gender: [], device: [] }` for a project campaign-service knows no campaigns
    // for. So a non-null-but-empty response rendered three blank cards instead of the empty
    // state that already existed for it.
    getAudience.mockReturnValue(of({ pulledAt: '2026-09-02T00:00:00Z', days: 30, age: [], gender: [], device: [] }));
    await render();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text, 'a valid empty response did not reach the empty state').toContain('No audience data available');
  });

  it('renders buckets when there is data', async () => {
    // The other direction, so the assertion above cannot be satisfied by always showing empty.
    getAudience.mockReturnValue(
      of({
        pulledAt: '2026-09-02T00:00:00Z',
        days: 30,
        // The REAL AudienceBucket shape -- the template formats every numeric field, so a
        // partial fixture throws in formatNumber rather than testing anything.
        age: [{ label: '25-34', impressions: 1000, clicks: 50, ctr: 5, spend: 25, conversions: 3 }],
        gender: [],
        device: [],
      })
    );
    await render();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).not.toContain('No audience data available');
  });

  it('surfaces the upstream reason rather than Angular generic text', async () => {
    // BaseApiError.toResponse serialises operator text as `{ error: string }`, so reading
    // `.error.message` yielded undefined and the operator saw "Http failure response for <url>".
    // A REAL HttpErrorResponse: `extractErrorMessage` narrows on `instanceof`, so a plain object
    // shaped like one takes the fallback path and proves nothing about the helper being wired.
    getAudience.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403, error: { error: 'Connect Google Ads for this project.' } })));
    await render();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text, 'the actionable upstream message was discarded').toContain('Connect Google Ads for this project.');
  });

  it('shows a restriction instead of cached audience data and resets on retry or foundation change', async () => {
    getAudience.mockReturnValue(
      of({
        pulledAt: '2026-10-01T00:00:00Z',
        days: 30,
        age: [{ label: '25-34', impressions: 100, clicks: 5, ctr: 5, spend: 2, conversions: 1 }],
        gender: [],
        device: [],
      })
    );
    await render();
    const el = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
    const refresh = () => {
      (el('audience-refresh') as HTMLButtonElement).click();
      fixture.detectChanges();
    };
    expect(el('audience-age')).not.toBeNull();

    getAudience.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403, error: { code: MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE } })));
    refresh();
    expect(el('audience-restricted')?.textContent).toContain('audience insights are limited to LF administrators');
    expect(el('audience-error')).toBeNull();
    expect(el('audience-age')).toBeNull();

    getAudience.mockReturnValue(new Subject<never>());
    refresh();
    expect(el('audience-restricted')).toBeNull();
    expect(el('audience-loading')).not.toBeNull();

    getAudience.mockReturnValue(of({ pulledAt: '', days: 30, age: [], gender: [], device: [] }));
    fixture.componentRef.setInput('projectSlug', 'acme-foundation');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el('audience-restricted')).toBeNull();
    expect(el('audience-empty')).not.toBeNull();
    expect(getAudience).toHaveBeenLastCalledWith('acme-foundation', 30);
  });

  it('notes a narrower window only for a settled read, never while one is in flight or after one failed (#7384)', async () => {
    // A 90-day pick that Google answers over 30 days, as the BFF reports it.
    getAudience.mockReturnValue(
      of({ pulledAt: '', days: 30, age: [{ label: '25-34', impressions: 10, clicks: 1, ctr: 10, spend: 1, conversions: 0 }], gender: [], device: [] })
    );
    await render();
    fixture.componentRef.setInput('days', 90);
    for (let cycle = 0; cycle < 3; cycle++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    const note = () => fixture.nativeElement.querySelector('[data-testid="audience-window-note"]');
    expect(note()?.textContent).toContain('last 30 days');

    const panel = fixture.componentInstance as unknown as { loading: { set(v: boolean): void }; error: { set(v: string | null): void } };
    panel.loading.set(true);
    fixture.detectChanges();
    expect(note()).toBeNull();

    panel.loading.set(false);
    panel.error.set('Failed to load audience data');
    fixture.detectChanges();
    expect(note()).toBeNull();
  });
});
