// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { MarketingOsChatPropertiesComponent } from './marketing-os-chat-properties.component';

describe('MarketingOsChatPropertiesComponent', () => {
  it('offers the Brand Manager an editable prompt and respects the existing draft and grant', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(MarketingOsChatPropertiesComponent);
    const root = fixture.nativeElement as HTMLElement;
    const choices: string[] = [];
    fixture.componentInstance.promptChosen.subscribe((text) => choices.push(text));
    fixture.componentRef.setInput('brandManager', true);
    fixture.componentRef.setInput('brandBook', true);
    fixture.componentRef.setInput('drafting', false);
    await fixture.whenStable();
    const button = root.querySelector<HTMLButtonElement>('[data-testid="marketing-os-properties-starter"]')!;
    expect(button.textContent).toContain('Review wording');
    button.click();
    expect(choices[0]).toContain('Check this draft');
    fixture.componentRef.setInput('drafting', true);
    await fixture.whenStable();
    button.click();
    expect(choices).toHaveLength(1);
    fixture.componentRef.setInput('brandBook', false);
    await fixture.whenStable();
    expect(root.textContent).not.toContain('Brand Book');
    expect(root.textContent).not.toContain('Check this draft');
  });

  it('keeps a message mounted when opening Brand Book and hides unrelated prompts during setup', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(MarketingOsChatPropertiesComponent);
    const find = (id: string) => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="marketing-os-properties-${id}"]`);
    fixture.componentRef.setInput('brandBook', true);
    fixture.componentRef.setInput('drafting', false);
    await fixture.whenStable();
    expect(find('brand-book')?.getAttribute('target')).toBe('_self');
    expect(find('wording')).not.toBeNull();

    fixture.componentRef.setInput('drafting', true);
    await fixture.whenStable();
    expect(find('brand-book')?.getAttribute('target')).toBe('_blank');
    expect(find('brand-book')?.textContent).toContain('opens in a new tab');
    expect(find('wording')?.hasAttribute('disabled')).toBe(true);

    fixture.componentRef.setInput('drafting', false);
    fixture.componentRef.setInput('preparingBuild', true);
    await fixture.whenStable();
    expect(find('brand-book')?.getAttribute('target')).toBe('_blank');
    expect(find('build')?.textContent).toContain('private draft');
    expect(find('wording')).toBeNull();
    expect(find('starter')).toBeNull();

    fixture.componentRef.setInput('brandBook', false);
    await fixture.whenStable();
    expect(find('brand-book')).toBeNull();
  });
});
