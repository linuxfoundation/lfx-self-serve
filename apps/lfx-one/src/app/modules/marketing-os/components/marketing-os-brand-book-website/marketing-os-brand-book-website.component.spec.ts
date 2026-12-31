// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MarketingOsBrandBookState } from '@lfx-one/shared/interfaces';
import { MarketingOsChatService } from '@services/marketing-os-chat.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsBrandBookWebsiteComponent } from './marketing-os-brand-book-website.component';

describe('Brand Manager website request', () => {
  const book: MarketingOsBrandBookState = {
    canManage: true,
    canGenerateFromWebsite: true,
    current: null,
    privateDraft: null,
    revisions: [],
    draftModel: { provider: 'openrouter', models: ['example/model'] },
  };
  const prepareBrandBuild = vi.fn();
  const readBrandDocument = vi.fn();
  const ask = vi.fn();
  let fixture: ComponentFixture<MarketingOsBrandBookWebsiteComponent>;
  const field = (id: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-testid="marketing-os-website-' + id + '"]');
  const type = async (id: string, value: string) => {
    const input = field(id)!.querySelector<HTMLInputElement>('input,textarea')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const choose = async (file: File) => {
    const input = field('guide')!;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  };
  const send = async () => {
    field('generate')!.querySelector('button')!.click();
    await fixture.whenStable();
  };
  beforeEach(async () => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: MarketingOsChatService, useValue: { prepareBrandBuild } },
        { provide: MarketingOsService, useValue: { readBrandDocument } },
      ],
    });
    fixture = TestBed.createComponent(MarketingOsBrandBookWebsiteComponent);
    fixture.componentRef.setInput('book', book);
    fixture.componentInstance.askRequested.subscribe(ask);
    await fixture.whenStable();
  });
  afterEach(() => fixture.destroy());

  it('prepares a URL-only request without calling a model or saving a draft', async () => {
    await type('url', 'www.example.org');
    await send();
    expect(prepareBrandBuild).toHaveBeenCalledExactlyOnceWith({
      prompt: 'Build the brand book from https://www.example.org/',
      expectedCurrentId: null,
      model: 'example/model',
      provider: 'openrouter',
    });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('rejects an insecure URL and keeps existing work private', async () => {
    await type('url', 'http://www.example.org');
    await send();
    expect(prepareBrandBuild).not.toHaveBeenCalled();
    expect(field('problem')?.textContent).toContain('https://');
    fixture.componentRef.setInput('book', { ...book, privateDraft: { id: 'mine' } });
    await fixture.whenStable();
    expect(field('generate')).toBeNull();
    fixture.componentRef.setInput('book', { ...book, revisions: [{ baseId: null, approvedAt: null, declinedAt: null }] });
    await fixture.whenStable();
    expect(field('generate')).toBeNull();
    expect(field('url')).toBeNull();
  });

  it('loads a saved setup, appends extracted guide text and offers the complete editable request', async () => {
    const file = new File([], 'brand-setup.json');
    Object.defineProperty(file, 'text', {
      value: async () => JSON.stringify({ format: 'brand-setup-v1', website: 'https://example.org', notes: 'Existing notes' }),
    });
    await choose(file);
    readBrandDocument.mockReturnValue(of({ text: 'Our mission', shortened: false }));
    await choose(new File(['document'], 'guide.docx'));
    expect(prepareBrandBuild).not.toHaveBeenCalled();
    await send();
    expect(prepareBrandBuild.mock.calls[0][0].prompt).toContain('https://example.org/, and use our existing messaging document');
    expect(prepareBrandBuild.mock.calls[0][0].prompt).toContain('--- Messaging document ---\nExisting notes\nOur mission');
  });

  it('leaves notes untouched when document extraction is partial', async () => {
    await type('notes', 'Keep this');
    readBrandDocument.mockReturnValue(of({ text: 'Incomplete', shortened: true }));
    await choose(new File(['document'], 'guide.pdf'));
    expect(field('problem')?.textContent).toContain('unchanged');
    await send();
    expect(prepareBrandBuild.mock.calls[0][0].prompt).toContain('--- Messaging document ---\nKeep this');
  });
});
