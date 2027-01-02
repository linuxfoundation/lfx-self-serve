// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MARKETING_OS_PRINT_LINGER_MS, MARKETING_OS_PRINT_WAIT_MS } from '@lfx-one/shared/constants';
import { MarketingOsBrandBookDraft } from '@lfx-one/shared/interfaces';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsBrandBookPrintComponent } from './marketing-os-brand-book-print.component';

describe('MarketingOsBrandBookPrintComponent', () => {
  const field = (text: string) => ({ text, excerpt: null });
  const url = 'https://brand.example/logo.png';
  const draft: MarketingOsBrandBookDraft = {
    summary: field('A summary'),
    audience: field('Developers'),
    voice: field('Plain'),
    keyMessages: field('Open'),
    terminology: field('Project'),
    kit: { logos: [{ label: 'Main', url }] },
  };
  const pixel = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  let fixture: ComponentFixture<MarketingOsBrandBookPrintComponent>;
  let print: ReturnType<typeof vi.fn>;

  const frames = () => [...document.querySelectorAll<HTMLIFrameElement>('[data-testid="marketing-os-print-frame"]')];
  /** Starts printing with the frame's dialog replaced, and returns once the dialog would be open. */
  const start = async () => {
    const calls = print.mock.calls.length;
    const printing = fixture.componentInstance.print();
    const view = frames()[0].contentWindow!;
    view.print = print as () => void;
    view.focus = vi.fn();
    view.stop = vi.fn();
    // Stops at the moment the dialog opens, because the clean-up timer starts there.
    for (let waited = 0; print.mock.calls.length === calls && waited <= MARKETING_OS_PRINT_WAIT_MS; waited += 100) {
      await vi.advanceTimersByTimeAsync(waited ? 100 : 0);
    }
    await printing;
    expect(print).toHaveBeenCalledTimes(calls + 1);
    return view;
  };

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    print = vi.fn();
    document.title = 'Marketing OS';
    fixture = TestBed.createComponent(MarketingOsBrandBookPrintComponent);
    fixture.componentRef.setInput('draft', draft);
    fixture.componentRef.setInput('heading', 'Example Brand Book');
    fixture.componentRef.setInput('version', 'Approved 2026-02-01');
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    document.title = '';
  });

  it('names the PDF while the dialog is open, then removes the frame and gives the tab its title back', async () => {
    const view = await start();
    expect(document.title).toBe('Example Brand Book');
    expect(view.document.title).toBe('Example Brand Book');
    view.dispatchEvent(new Event('afterprint'));
    expect(frames()).toEqual([]);
    expect(document.title).toBe('Marketing OS');
  });

  it('cleans up by itself where the browser never says the dialog closed', async () => {
    await start();
    await vi.advanceTimersByTimeAsync(MARKETING_OS_PRINT_LINGER_MS - 1);
    expect(frames()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(frames()).toEqual([]);
    expect(document.title).toBe('Marketing OS');
  });

  it('prints again from one new frame, and the first one’s timer leaves it alone', async () => {
    const first = await start();
    await vi.advanceTimersByTimeAsync(MARKETING_OS_PRINT_LINGER_MS / 2);
    const second = await start();
    expect(second === first).toBe(false);
    expect(frames()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(MARKETING_OS_PRINT_LINGER_MS / 2);
    expect(frames()).toHaveLength(1);
    second.dispatchEvent(new Event('afterprint'));
    expect(frames()).toEqual([]);
    expect(document.title).toBe('Marketing OS');
  });

  it('does not take back a title the app has set since', async () => {
    const view = await start();
    document.title = 'Another page';
    view.dispatchEvent(new Event('afterprint'));
    expect(document.title).toBe('Another page');
  });

  it('stops when the page closes before the dialog opened', async () => {
    const printing = fixture.componentInstance.print();
    const view = frames()[0].contentWindow!;
    view.print = print as () => void;
    fixture.destroy();
    await vi.advanceTimersByTimeAsync(MARKETING_OS_PRINT_WAIT_MS);
    await printing;
    expect(print).not.toHaveBeenCalled();
    expect(frames()).toEqual([]);
    expect(document.title).toBe('Marketing OS');
  });

  it.each(['white', 'color'])('keeps a dark print background only for the reverse mark (%s)', async (variant) => {
    fixture.componentRef.setInput('logos', { [url]: '/images/brands/lf-stacked-' + variant + '.svg' });
    fixture.detectChanges();
    const view = await start();
    const image = view.document.querySelector('[data-testid="marketing-os-logo"]');
    expect(image?.classList.contains('bg-ui-neutral-900')).toBe(variant === 'white');
    expect(view.document.head.textContent).toContain('print-color-adjust: exact');
  });

  it('prints a logo only from the image already read, never from its website', async () => {
    const view = await start();
    expect(view.document.querySelector('img')).toBeNull();
    expect(view.document.querySelector(`a[href="${url}"]`)).not.toBeNull();
    view.dispatchEvent(new Event('afterprint'));

    fixture.componentRef.setInput('logos', { [url]: pixel });
    fixture.detectChanges();
    const again = await start();
    expect([...again.document.images].map((image) => image.getAttribute('src'))).toEqual([pixel]);
  });
});
