// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MarketingOsBrandBookDraft } from '@lfx-one/shared/interfaces';
import { marketingOsBookSections } from '@lfx-one/shared/utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { approvedMaterials, mediaKit } from './materials';
import { MarketingOsBrandStudioComponent } from './marketing-os-brand-studio.component';

describe('MarketingOsBrandStudioComponent', () => {
  const field = (text: string) => ({ text, excerpt: null });
  const named = (name: string) => [{ name, description: `${name} described` }];
  /** Something in every part a book can have, each with words of its own. */
  const full: MarketingOsBrandBookDraft = {
    summary: field('Summary words'),
    audience: field('Audience words'),
    voice: field('Voice words'),
    keyMessages: field('Message words'),
    terminology: field('Term words'),
    framework: {
      vision: 'Vision words',
      mission: 'Mission words',
      positioning: 'Positioning words',
      tagline: 'Tagline words',
      pillars: [
        { title: 'Pillar one', value: 'Value one', message: 'Message one', proof: 'Proof one', soundBites: 'Bite one' },
        { title: 'Pillar two', message: 'Message two', proofPoints: ['Point a', 'Point b'], quotes: ['Quote a', 'Quote b'] },
      ],
    },
    kit: {
      name: 'Example Foundation',
      shortName: 'ExF',
      website: 'https://brand.example/',
      introduction: 'Introduction words',
      boilerplate: 'Boilerplate words',
      products: 'Product words',
      features: named('Feature'),
      differentiators: ['Different words'],
      design: 'Design words',
      photographyStyle: 'Photo words',
      illustrationStyle: 'Drawing words',
      colors: [{ name: 'Ink', value: '#0A1B2C' }],
      fonts: [{ name: 'Body', family: 'Example Sans' }],
      logos: [{ label: 'Main logo', url: 'https://brand.example/logo.png' }],
      rules: ['Rule words'],
      lookupRules: ['Lookup words'],
      traits: named('Trait'),
      writingStyle: 'Style words',
      formatting: 'Format words',
      vocabulary: [{ avoid: 'Avoided', use: 'Preferred' }],
      examples: [{ before: 'Before words', after: 'After words' }],
      audiences: named('Reader'),
      copy: [{ id: 'copy-1', audience: 'Copy audience', purpose: 'Copy purpose', text: 'Copy words' }],
      claims: [{ id: 'claim-1', text: 'Claim words', source: 'Claim source', verifiedOn: '2026-01-01', expiresOn: '2026-12-31' }],
      assets: [{ id: 'asset-1', label: 'Asset words', kind: 'logo', purpose: 'Asset purpose', usage: 'unrestricted', url: 'https://brand.example/a.svg' }],
      links: [{ label: 'Link words', url: 'javascript:alert(1)' }],
    },
  };
  let fixture: ComponentFixture<MarketingOsBrandStudioComponent>;
  const find = (id: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const tabs = ['overview', 'messaging', 'visual', 'voice', 'rules', 'products'];
  const open = async (tab: string) => {
    find(`ui-tab-${tab}`)?.click();
    await fixture.whenStable();
    return find(`marketing-os-book-${tab}`)!;
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(MarketingOsBrandStudioComponent);
    fixture.componentRef.setInput('draft', full);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('counts only prompt and on-demand rules across the six tabs', () => {
    expect(tabs.every((tab) => find(`ui-tab-${tab}`))).toBe(true);
    expect(find('ui-tab-count-rules')?.textContent?.trim()).toBe('2');
  });

  const button = (name: string, scope: ParentNode = fixture.nativeElement) =>
    Array.from(scope.querySelectorAll('button')).find((b) => b.textContent?.trim() === name);
  const click = async (name: string, scope: ParentNode = fixture.nativeElement) => {
    const found = button(name, scope);
    expect(found, name).toBeDefined();
    found!.click();
    await fixture.whenStable();
  };

  it.each(['midnight', 'return'])('refreshes proof and assets in an open Use tab at UTC day change (%s)', (trigger) => {
    fixture.destroy();
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date('2026-12-31T23:59:59Z'));
    fixture = TestBed.createComponent(MarketingOsBrandStudioComponent);
    const claim = full.kit!.claims![0];
    const asset = full.kit!.assets![0];
    fixture.componentRef.setInput('draft', {
      ...full,
      kit: {
        ...full.kit,
        assets: [{ ...asset, expiresOn: '2026-12-31' }],
        claims: [claim, { ...claim, id: 'next', text: 'New proof', verifiedOn: '2027-01-01', expiresOn: '2027-01-31' }],
      },
    });
    fixture.componentRef.setInput('approved', true);
    fixture.detectChanges();
    button('Use')!.click();
    fixture.detectChanges();
    const materials = fixture.nativeElement.querySelector('lfx-marketing-os-brand-materials') as HTMLElement;
    expect(materials.textContent).toContain('Claim words');
    expect(materials.querySelector('a[href="https://brand.example/a.svg"]')).not.toBeNull();
    expect(materials.textContent).not.toContain('New proof');
    if (trigger === 'midnight') {
      vi.advanceTimersByTime(1000);
    } else {
      vi.setSystemTime(new Date('2027-01-01T03:00:00Z'));
      document.dispatchEvent(new Event('visibilitychange'));
    }
    fixture.detectChanges();
    expect(materials.textContent).not.toContain('Claim words');
    expect(materials.querySelector('a[href="https://brand.example/a.svg"]')).toBeNull();
    expect(materials.textContent).toContain('New proof');
  });

  it('limits reuse to the approved book and offers edit access to a reader', async () => {
    expect(button('Manage')).toBeUndefined();
    expect(button('Use')).toBeUndefined();
    let requests = 0;
    fixture.componentInstance.accessRequested.subscribe(() => requests++);
    await click('Request edit access');
    expect(requests).toBe(1);
    fixture.componentRef.setInput('approved', true);
    fixture.componentRef.setInput('versionNumber', 2);
    await fixture.whenStable();
    await click('Use');
    const input = fixture.nativeElement.querySelector('input[type=search]') as HTMLInputElement;
    input.value = 'main logo';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Approved v2 · 1 result');
    input.value = 'No such result';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No approved materials match');
    await click('Clear search');
    expect(fixture.nativeElement.textContent).toContain('Approved copy');
    await open('messaging');
    expect(fixture.nativeElement.textContent).toContain('Strategy ladder');
  });

  it('previews approved rules without showing saved changes, then returns to Manage', async () => {
    fixture.componentRef.setInput('approved', true);
    fixture.componentRef.setInput('canEdit', true);
    fixture.componentRef.setInput('privateRules', { rules: ['A private rule'] });
    await open('rules');
    expect(fixture.nativeElement.textContent).toContain('A private rule');
    fixture.componentRef.setInput('botContext', [{ label: 'Rule 1', text: 'Published writing guidance' }]);
    await click('Manage');
    expect(find('marketing-os-writing-guidance')?.textContent).toContain('Published writing guidance');
    await click('Preview as reader');
    expect(find('marketing-os-writing-guidance')).toBeNull();
    expect(button('Manage')).toBeUndefined();
    expect(button('Request edit access')).toBeUndefined();
    expect(fixture.nativeElement.textContent).not.toContain('A private rule');
    expect(fixture.nativeElement.textContent).toContain('Rule words');
    await click('Return to Manage');
    expect(button('Review history and sources')).toBeDefined();
    const edits: string[] = [];
    fixture.componentInstance.editRequested.subscribe((v) => edits.push(v));
    await click('Identity');
    expect(edits).toEqual(['identity']);
  });

  it('moves a lookup rule into the prompt only through a private change', async () => {
    fixture.componentRef.setInput('canEdit', true);
    const changes: unknown[] = [];
    fixture.componentInstance.rulesChanged.subscribe((next) => changes.push(next));
    await open('rules');
    expect(button('Move down')?.disabled).toBe(true);
    fixture.componentRef.setInput('canChangeRules', true);
    await fixture.whenStable();
    await click('Move down');
    expect(changes).toEqual([{ rules: ['Lookup words'], lookupRules: ['Rule words'] }]);
    expect(full.kit?.rules).toEqual(['Rule words']);
  });

  it('opens a focused reader drawer, then lets a manager edit the same section', async () => {
    await open('messaging');
    await click('View');
    const drawer = document.querySelector('[role="dialog"]')!;
    expect(drawer.textContent).toContain('Vision words');
    expect(button('Edit Messaging Framework', drawer)).toBeUndefined();
    const edits: string[] = [];
    fixture.componentInstance.editRequested.subscribe((section) => edits.push(section));
    fixture.componentRef.setInput('canEdit', true);
    await fixture.whenStable();
    await click('Edit Messaging Framework', drawer);
    expect(edits).toEqual(['messaging']);
  });

  it('offers Undo only after a matching private save and withdraws it on later edits', async () => {
    fixture.componentRef.setInput('canEdit', true);
    fixture.componentRef.setInput('canChangeRules', true);
    const changes: unknown[] = [];
    fixture.componentInstance.rulesChanged.subscribe((next) => changes.push(next));
    await open('rules');
    await click('Remove');
    expect(button('Undo')).toBeUndefined();
    fixture.componentRef.setInput('privateRules', { lookupRules: ['Lookup words'] });
    await fixture.whenStable();
    await click('Undo');
    expect(changes).toEqual([
      { rules: [], lookupRules: ['Lookup words'] },
      { rules: ['Rule words'], lookupRules: ['Lookup words'] },
    ]);
    fixture.componentRef.setInput('privateRules', { lookupRules: ['Lookup words'], traits: named('New') });
    await fixture.whenStable();
    expect(button('Undo')).toBeUndefined();
  });

  it('adds a vocabulary pair without removing other rules', async () => {
    fixture.componentRef.setInput('canEdit', true);
    fixture.componentRef.setInput('canChangeRules', true);
    const changes: unknown[] = [];
    fixture.componentInstance.rulesChanged.subscribe((next) => changes.push(next));
    await open('rules');
    for (const [label, value] of [
      ['Avoid word', 'Old'],
      ['Use word', 'New'],
    ]) {
      const input = fixture.nativeElement.querySelector('input[aria-label="' + label + '"]') as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    await fixture.whenStable();
    await click('Add vocabulary');
    expect(changes).toEqual([
      {
        rules: ['Rule words'],
        lookupRules: ['Lookup words'],
        vocabulary: [
          { avoid: 'Avoided', use: 'Preferred' },
          { avoid: 'Old', use: 'New' },
        ],
      },
    ]);
  });

  it('opens the approved magazine, jumps to audiences and closes', async () => {
    fixture.componentInstance.showMagazine();
    expect(document.querySelector('[aria-label="Magazine Preview"]')).toBeNull();
    fixture.componentRef.setInput('approved', true);
    fixture.componentRef.setInput('versionNumber', 2);
    await fixture.whenStable();
    fixture.componentInstance.showMagazine();
    await fixture.whenStable();
    await click('07 · Audiences & Links', document);
    expect(document.body.textContent).toContain('Spread 5 / 5');
    expect(document.body.textContent).toContain('07 · Audiences & Links');
    await click('← Prev', document);
    expect(document.body.textContent).toContain('Spread 4 / 5');
    await click('Close (Esc)', document);
    expect(document.querySelector('[aria-label="Magazine Preview"]')).toBeNull();
  });

  it('turns from the page or keyboard, respects the bounds and keeps controls independent', async () => {
    fixture.componentRef.setInput('approved', true);
    await fixture.whenStable();
    fixture.componentInstance.showMagazine();
    await fixture.whenStable();
    const magazine = document.querySelector<HTMLElement>('.magazine')!;
    const page = (side: string) => magazine.querySelector<HTMLElement>(`.arriving .page:${side}-child footer`)!;
    const status = () => magazine.querySelector('[role="status"]')?.textContent;
    expect(button('← Prev', magazine)?.disabled).toBe(true);
    page('first').click();
    await fixture.whenStable();
    expect(status()).toContain('Spread 1 / 5');
    page('last').click();
    await fixture.whenStable();
    expect(status()).toContain('Spread 2 / 5');
    magazine.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await fixture.whenStable();
    expect(status()).toContain('Spread 3 / 5');
    page('first').click();
    await fixture.whenStable();
    expect(status()).toContain('Spread 2 / 5');
    await click('← Prev', magazine);
    button('07 · Audiences & Links', magazine)?.focus();
    await click('07 · Audiences & Links', magazine);
    expect(status()).toContain('Spread 5 / 5');
    expect(button('Next →', magazine)?.disabled).toBe(true);
    expect(document.activeElement).toBe(magazine.querySelector('[role="status"]'));
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await fixture.whenStable();
    expect(status()).toContain('Spread 4 / 5');
    expect(magazine.querySelectorAll('.spread')).toHaveLength(1);
    await click('Close (Esc)', magazine);
  });

  it('keeps retired assets, expired proof and forbidden wording out of reused material', () => {
    const asset = full.kit!.assets![0];
    const book = {
      ...full,
      kit: { ...full.kit, assets: [asset, { ...asset, replaces: asset.id, id: 'new', url: full.kit!.logos![0].url, usage: 'ask-first' }] },
    };
    const approved = approvedMaterials(book, '2027-01-01');
    expect(approved.logos).toEqual([]);
    expect(approved.copy.map((c) => c.text)).not.toContain('Avoided');
    expect(approved.copy.map((c) => c.text)).not.toContain('Before words');
    expect(approved.claims).toEqual([]);
    const kit = mediaKit(book, '2027-01-01');
    expect(kit.logos).toEqual([]);
    expect(kit.text).toContain('Mission words');
    expect(kit.text).not.toContain('Claim words');
    expect(kit.text).not.toContain('Lookup words');
    expect(kit.text).not.toContain('Asset words');
  });

  it('leaves nothing out: every value of the book is on one of the tabs', async () => {
    let page = '';
    for (const tab of tabs) page += (await open(tab)).textContent;
    const values = marketingOsBookSections(full).flatMap((section) => {
      switch (section.kind) {
        case 'text':
          return section.entries.map(({ value }) => value);
        case 'list':
          return section.items;
        case 'colors':
          return section.swatches.flatMap(({ name, value }) => [name, value]);
        default:
          return section.records.flatMap((record) => record.flatMap(({ value }) => value.split('\n')));
      }
    });
    expect(values.length).toBeGreaterThan(40);
    expect(values.filter((value) => !page.includes(value))).toEqual([]);
  });

  it('shows a logo as an image only when it was read through the service', async () => {
    const panel = await open('visual');
    expect(panel.querySelector('img')).toBeNull();
    expect(find('marketing-os-logo-card')?.querySelector('a')?.href).toBe('https://brand.example/logo.png');
    fixture.componentRef.setInput('logos', { 'https://brand.example/logo.png': 'blob:logo-1' });
    await fixture.whenStable();
    expect(find('marketing-os-logo')?.getAttribute('src')).toBe('blob:logo-1');
  });

  it('never links an unsafe address', async () => {
    const panel = await open('products');
    expect(panel.textContent).toContain('javascript:alert(1)');
    expect(panel.querySelector('a')).toBeNull();
  });

  it('says when a version has nothing for a tab', async () => {
    fixture.componentRef.setInput('draft', { ...full, framework: undefined, keyMessages: field(''), kit: undefined });
    await fixture.whenStable();
    await open('messaging');
    expect(find('marketing-os-book-empty-tab')).not.toBeNull();
    expect(find('ui-tab-count-rules')).toBeNull();
  });
});
