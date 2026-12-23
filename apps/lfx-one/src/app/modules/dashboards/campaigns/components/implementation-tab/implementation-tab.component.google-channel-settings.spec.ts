// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ImplementationTabComponent } from './implementation-tab.component';
import { configureGoogleTab, seedChannel, stubCreativeLibraryUpload, tabComponentUnderTest } from './implementation-tab.spec-helper';

stubCreativeLibraryUpload();

/**
 * Wiring only (#7421): the Display optimized targeting and Performance Max final URL expansion toggles, and the Display
 * editorial-policy hold. The rules themselves are table-tested in campaign-google-channel-settings.utils.spec.ts and
 * campaign-google-display-copy-policy.utils.spec.ts.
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
});
