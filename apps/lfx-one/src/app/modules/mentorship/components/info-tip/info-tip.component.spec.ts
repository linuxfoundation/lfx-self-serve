// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { beforeEach, describe, expect, it } from 'vitest';

import { InfoTipComponent } from './info-tip.component';

describe('InfoTipComponent', () => {
  let fixture: ComponentFixture<InfoTipComponent>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [InfoTipComponent], providers: [provideNoopAnimations()] });
    fixture = TestBed.createComponent(InfoTipComponent);
    fixture.componentRef.setInput('text', 'What the setting does.');
    fixture.componentRef.setInput('ariaLabel', 'About the setting');
    fixture.componentRef.setInput('descriptionId', 'setting-help');
    fixture.componentRef.setInput('testId', 'setting-info');
    fixture.detectChanges();
  });

  const button = (): HTMLButtonElement | null => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="setting-info"]');

  it('is a named button a keyboard can reach', () => {
    expect(button()?.tagName).toBe('BUTTON');
    expect(button()?.getAttribute('type')).toBe('button');
    expect(button()?.getAttribute('aria-label')).toBe('About the setting');
  });

  it('describes the button with a hidden copy of the text', () => {
    const description = (fixture.nativeElement as HTMLElement).querySelector('#setting-help');

    expect(button()?.getAttribute('aria-describedby')).toBe('setting-help');
    expect(description?.textContent?.trim()).toBe('What the setting does.');
    expect(description?.classList.contains('sr-only')).toBe(true);
  });
});
