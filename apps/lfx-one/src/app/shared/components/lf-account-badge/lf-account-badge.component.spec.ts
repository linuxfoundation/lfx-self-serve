// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { LfAccountBadgeComponent } from './lf-account-badge.component';

@Component({
  selector: 'lfx-lf-account-badge-test-host',
  imports: [LfAccountBadgeComponent],
  template: `<lfx-lf-account-badge data-testid="picker-option-lf-account" />`,
})
class HostComponent {}

describe('LfAccountBadgeComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [LfAccountBadgeComponent, HostComponent] }).compileComponents();
  });

  it('shows the LF Account label in a small accent subtle uikit badge with a decorative shield icon', async () => {
    const fixture = TestBed.createComponent(LfAccountBadgeComponent);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const badge = host.querySelector('[data-testid="ui-badge"]') as HTMLElement;
    const icon = badge.querySelector('i') as HTMLElement;

    expect(host.textContent?.trim()).toBe('LF Account');
    expect(host.className).toContain('inline-flex');
    expect(host.className).toContain('shrink-0');
    expect(badge.className).toContain('bg-ui-accent-100');
    expect(badge.className).toContain('text-ui-accent-700');
    expect(badge.className).toContain('h-[20px]');
    expect(badge.className).toContain('whitespace-nowrap');
    expect(icon.classList).toContain('fa-shield-check');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps a test id the picker sets on the element, with the label as its text', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const marker = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="picker-option-lf-account"]');

    expect(marker?.tagName.toLowerCase()).toBe('lfx-lf-account-badge');
    expect(marker?.textContent?.trim()).toBe('LF Account');
    expect(marker?.querySelector('[data-testid="ui-badge"]')).not.toBeNull();
  });
});
