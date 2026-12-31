// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { MarketingOsChatComposerComponent } from './marketing-os-chat-composer.component';

describe('MarketingOsChatComposerComponent', () => {
  it('names the recipient for screen readers and keeps the visible Tab hint on the suggestion', async () => {
    const fixture = TestBed.createComponent(MarketingOsChatComposerComponent);
    fixture.componentRef.setInput('botName', 'CMO Agent');
    fixture.componentRef.setInput('character', 'cmo');
    fixture.componentRef.setInput('draft', '');
    fixture.componentRef.setInput('ready', true);
    fixture.componentRef.setInput('starter', true);
    fixture.componentRef.setInput('suggestion', 'Plan a campaign');
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const box = root.querySelector('textarea')!;
    expect(box.placeholder).toBe('What would you like to work on?');
    expect(box.getAttribute('aria-label')).toBe('Message CMO Agent');
    expect(root.querySelector('#marketing-os-composer-help .sr-only')?.textContent).toContain('Escape');
    expect(root.querySelector('[data-testid="marketing-os-starter"] lfx-ui-keyboard-input')).not.toBeNull();

    fixture.componentRef.setInput('botName', 'Brand Manager');
    fixture.componentRef.setInput('character', 'brand');
    fixture.componentRef.setInput('suggestion', '');
    await fixture.whenStable();
    expect(box.placeholder).toBe('Message Brand Manager');
    expect(box.getAttribute('aria-label')).toBe('Message Brand Manager');
  });
});
