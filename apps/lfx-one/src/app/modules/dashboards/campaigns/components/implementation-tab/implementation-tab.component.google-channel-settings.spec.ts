// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ImplementationTabComponent } from './implementation-tab.component';
import { configureGoogleTab, GOOGLE_BASE_DRAFT, seedChannel, stubCreativeLibraryUpload, tabComponentUnderTest } from './implementation-tab.spec-helper';

stubCreativeLibraryUpload();

/**
 * Wiring only (#7421): the Display optimized targeting and Performance Max final URL expansion toggles, the Display
 * editorial-policy hold, and the Display frequency cap (#7531). The rules themselves are table-tested in
 * campaign-google-channel-settings.utils.spec.ts, campaign-google-display-copy-policy.utils.spec.ts and
 * campaign-google-frequency-cap.utils.spec.ts.
 */
describe('ImplementationTabComponent google channel settings and display copy policy', () => {
  let fixture: ComponentFixture<ImplementationTabComponent>;
  const query = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);

  beforeEach(async () => {
    await configureGoogleTab();
    fixture = TestBed.createComponent(tabComponentUnderTest());
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('shows each toggle on its own channel and sends nothing until it is turned on', () => {
    const c = seedChannel(fixture, { includeDisplay: true });
    fixture.detectChanges();
    expect(query('implementation-google-display-optimized-targeting-section')).not.toBeNull();
    expect(query('implementation-google-pmax-final-url-expansion-section')).toBeNull();
    expect(c['googleTargetingPayload']()).not.toHaveProperty('displayOptimizedTargeting');

    c['onGoogleDisplayOptimizedTargetingChange'](true);
    c['onGooglePerformanceMaxFinalUrlExpansionChange'](true);
    expect(c['googleTargetingPayload']()).toMatchObject({ displayOptimizedTargeting: true });
    expect(c['googleTargetingPayload']()).not.toHaveProperty('performanceMaxFinalUrlExpansion');

    c['campaignForm'].patchValue({ includeDisplay: false, includePerformanceMax: true });
    fixture.detectChanges();
    expect(query('implementation-google-pmax-final-url-expansion-section')).not.toBeNull();
    expect(c['googleTargetingPayload']()).toMatchObject({ performanceMaxFinalUrlExpansion: true });
    expect(c['googleTargetingPayload']()).not.toHaveProperty('displayOptimizedTargeting');
  });

  it('holds Create on Display copy Google refuses, naming the field', () => {
    const c = seedChannel(fixture, { includeDisplay: true });
    // The ad has no images, so the minimums line would hold Create first; it is stubbed so the policy line is the one read.
    c['googleCreativeError'] = () => null;
    c['campaignForm'].controls.displayCreative.patchValue({ headlines: 'Join us at KubeCon\nRegister now!' });
    fixture.detectChanges();

    expect(c['googleDisplayCopyPolicyError']()).toContain('Display headline 2 "Register now!" uses an exclamation mark');
    expect(c['createBlockedReason']()).toContain('headline 2');
    expect(query('implementation-google-display-copy-policy-error')?.textContent).toContain('headline 2');
  });

  it('offers and sends the frequency cap only on Display with an explicit yes, and holds a cap it cannot send (#7531)', () => {
    const c = seedChannel(fixture, { includeDisplay: true });
    fixture.detectChanges();
    expect(query('implementation-google-frequency-cap-section')).toBeNull();

    fixture.componentRef.setInput('googleFrequencyCapEnabled', true);
    fixture.detectChanges();
    expect(query('implementation-google-frequency-cap-section')).not.toBeNull();
    c['onGoogleFrequencyCapChange']({ impressions: 4, timeUnit: 'week' });
    expect(c['googleTargetingPayload']()).toMatchObject({ googleFrequencyCap: { impressions: 4, timeUnit: 'week' } });
    expect(c['googleFrequencyCapHeldWarning']()).toBe('');

    // Turned off while a cap is held: nothing sent, the notice says why, and Remove clears it.
    fixture.componentRef.setInput('googleFrequencyCapEnabled', false);
    fixture.detectChanges();
    expect(c['googleTargetingPayload']()).not.toHaveProperty('googleFrequencyCap');
    expect(query('implementation-google-frequency-cap-held')?.textContent).toContain('not available on this deployment');
    expect(c['createBlockedReason']()).toBe('Google Ads: resolve the frequency cap notice.');
    c['onGoogleFrequencyCapChange'](null);
    fixture.detectChanges();
    expect(query('implementation-google-frequency-cap-held')).toBeNull();
    expect(c['createBlockedReason']() ?? '').not.toContain('frequency cap');
  });

  it('restores a half-typed cap with its error rather than dropping it (#7531)', () => {
    const c = seedChannel(fixture, { includeDisplay: true });
    fixture.componentRef.setInput('googleFrequencyCapEnabled', true);
    fixture.componentRef.setInput('draft', { ...GOOGLE_BASE_DRAFT, googleFrequencyCap: { impressions: 0, timeUnit: 'day' } });
    c['applyDraft']();
    // The base draft's channel flags land with it; Display is put back so the cap is offered.
    c['campaignForm'].patchValue({ includeSearch: false, includeDisplay: true });
    fixture.detectChanges();
    expect(c['googleFrequencyCap']()).toEqual({ impressions: 0, timeUnit: 'day' });
    expect(c['googleFrequencyCapError']()).toContain('from 1 to 1,000');
    expect(c['createBlockedReason']()).toBe('Google Ads: fix the frequency cap.');
    c['onGoogleFrequencyCapChange']({ impressions: 5, timeUnit: 'day' });
    expect(c['createBlockedReason']() ?? '').not.toContain('frequency cap');

    // Off Display the cap is held quietly, as optimized targeting is: kept in the draft, not sent, not blocking.
    c['campaignForm'].patchValue({ includeDisplay: false, includeSearch: true });
    fixture.detectChanges();
    expect(c['googleFrequencyCap']()).toEqual({ impressions: 5, timeUnit: 'day' });
    expect(c['googleTargetingPayload']()).not.toHaveProperty('googleFrequencyCap');
    expect(c['createBlockedReason']() ?? '').not.toContain('frequency cap');
  });
});
