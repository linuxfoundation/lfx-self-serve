// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MarketingOsBrandBookDraft } from '@lfx-one/shared/interfaces';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsBrandBookEditorComponent } from './marketing-os-brand-book-editor.component';

describe('MarketingOsBrandBookEditorComponent', () => {
  const field = (text: string) => ({ text, excerpt: text });
  const draft: MarketingOsBrandBookDraft = {
    summary: field('A community of maintainers.'),
    audience: field('Developers'),
    voice: field('Friendly'),
    keyMessages: field('Work together'),
    terminology: field('Open source'),
    framework: {
      tagline: 'Built on trust.',
      pillars: [
        { title: 'One', message: 'A' },
        { title: 'Two', message: 'B' },
      ],
    },
    kit: {
      name: 'Example',
      website: 'https://example.org',
      colors: [{ name: 'Navy', value: '#0a1b2c' }],
      rules: ['Use the right logo.'],
      lookupRules: ['Check attribution.'],
    },
  };
  let fixture: ComponentFixture<MarketingOsBrandBookEditorComponent>;
  let host: HTMLElement;
  const saved = vi.fn();
  const show = async (section: string, initiallyDirty = false) => {
    fixture = TestBed.createComponent(MarketingOsBrandBookEditorComponent);
    fixture.componentRef.setInput('section', section);
    fixture.componentRef.setInput('dirty', initiallyDirty);
    fixture.componentRef.setInput('draft', draft);
    fixture.componentRef.setInput('base', draft);
    fixture.componentRef.setInput('beforeLabel', 'Approved version 2');
    fixture.componentInstance.saved.subscribe(saved);
    host = fixture.nativeElement;
    document.body.appendChild(host);
    await fixture.whenStable();
  };
  afterEach(() => {
    fixture.destroy();
    saved.mockReset();
  });
  const find = (key: string) => host.querySelector<HTMLElement>('[data-testid="marketing-os-editor-' + key + '"]');
  const fieldControl = (key: string) => find(key)!.querySelector<HTMLInputElement | HTMLTextAreaElement>('input,textarea')!;
  const type = async (key: string, text: string) => {
    const el = fieldControl(key);
    el.value = text;
    el.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const tap = async (key: string) => {
    find(key)!.querySelector('button')!.click();
    await fixture.whenStable();
  };

  it('shows the six Identity fields and compares only the changed words before a private save', async () => {
    await show('identity');
    expect(host.querySelectorAll('input,textarea')).toHaveLength(6);
    expect(document.activeElement).toBe(fieldControl('kit.name'));
    expect(find('review')!.querySelector('button')!.disabled).toBe(true);
    await type('framework.tagline', 'Built on transparency.');
    expect(fixture.componentInstance.dirty()).toBe(true);
    await tap('review');
    expect(saved).not.toHaveBeenCalled();
    const diff = find('comparison')!;
    expect(diff.textContent).toContain('Approved version 2 to proposed');
    expect(diff.querySelector('del')?.textContent).toContain('trust');
    expect(diff.querySelector('ins')?.textContent).toContain('transparency');
    expect(diff.textContent).toContain('1 removed · 1 added');
    expect(diff.querySelectorAll('section')).toHaveLength(1);
    expect(document.activeElement).toBe(diff);
    await tap('cancel');
    expect(fieldControl('framework.tagline').value).toBe('Built on transparency.');
    await tap('review');
    await tap('save');
    expect(saved).toHaveBeenCalledExactlyOnceWith({ ...draft, framework: { ...draft.framework, tagline: 'Built on transparency.' } });
  });

  it('keeps both complete values visible for a short title replacement', async () => {
    await show('identity');
    await type('framework.tagline', 'Built together.');
    await tap('review');
    const diff = find('comparison')!;
    expect(diff.querySelector('del,ins')).toBeNull();
    expect(diff.querySelector('[data-testid="marketing-os-wording-before"] p')?.textContent).toBe('Built on trust.');
    expect(diff.querySelector('[data-testid="marketing-os-wording-after"] p')?.textContent).toBe('Built together.');
  });

  it('disarms Review changes when reverted, and keeps invalid edits beside their field', async () => {
    await show('identity');
    await type('kit.name', 'Changed');
    await type('kit.name', 'Example');
    expect(fixture.componentInstance.dirty()).toBe(false);
    await type('kit.website', 'http://example.org');
    await tap('review');
    expect(find('kit.website')?.textContent).toContain('https://');
    expect(document.activeElement).toBe(fieldControl('kit.website'));
    expect(saved).not.toHaveBeenCalled();
  });

  it('keeps the two sets of rules separate and preserves the current text while saving', async () => {
    await show('rules');
    await type('rules', 'Use the right logo.\nCheck contrast.');
    await tap('review');
    await tap('save');
    expect(saved).toHaveBeenCalledWith({ ...draft, kit: { ...draft.kit, rules: ['Use the right logo.', 'Check contrast.'] } });
    fixture.componentRef.setInput('saving', true);
    await fixture.whenStable();
    await tap('save');
    expect(saved).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('saving', false);
    await fixture.whenStable();
    await tap('save');
    expect(saved.mock.calls[1]).toEqual(saved.mock.calls[0]);
  });

  it('moves a pillar together with its contents', async () => {
    await show('messaging');
    await type('pillars.0.quotes', 'A\nB\nC\nD\nE');
    await tap('review');
    expect(find('pillars.0.quotes')?.textContent).toContain('no more than 4');
    await type('pillars.0.quotes', 'A\nB');
    host.querySelector<HTMLButtonElement>('button[aria-label="Move pillar 1 down"]')!.click();
    await fixture.whenStable();
    expect(fieldControl('pillars.0.title').value).toBe('Two');
    await tap('review');
    await tap('save');
    expect(saved.mock.calls[0][0].framework.pillars).toEqual([draft.framework!.pillars[1], { ...draft.framework!.pillars[0], quotes: ['A', 'B'] }]);
  });

  it('keeps the color picker and hex input together', async () => {
    await show('visual');
    const picker = host.querySelector<HTMLInputElement>('input[type=color]')!;
    picker.value = '#0a0b0c';
    picker.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(fieldControl('colors.0.value').value).toBe('#0a0b0c');
    await tap('review');
    await tap('save');
    expect(saved.mock.calls[0][0].kit.colors).toEqual([{ name: 'Navy', value: '#0A0B0C' }]);
  });

  it('allows a newly prepared book to be saved immediately without editing the generated text', async () => {
    await show('all', true);
    await tap('save');
    expect(saved).toHaveBeenCalledExactlyOnceWith(draft);
  });

  it('keeps the full draft editor collapsible and opens a hidden error on save', async () => {
    await show('all');
    expect(host.querySelectorAll('details[open]')).toHaveLength(1);
    expect(find('save')!.querySelector('button')!.disabled).toBe(true);
    await type('colors.0.value', 'blue');
    await tap('save');
    expect(find('colors')!.closest('details')?.open).toBe(true);
    expect(document.activeElement).toBe(fieldControl('colors.0.value'));
    expect(saved).not.toHaveBeenCalled();
  });
});
