// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MarketingOsBrandBookDraft } from '@lfx-one/shared/interfaces';
import { marketingOsBookSections } from '@lfx-one/shared/utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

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

  afterEach(() => fixture.destroy());

  it('has six tabs, and counts the rules', () => {
    expect(tabs.every((tab) => find(`ui-tab-${tab}`))).toBe(true);
    expect(find('ui-tab-count-rules')?.textContent?.trim()).toContain('4');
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
