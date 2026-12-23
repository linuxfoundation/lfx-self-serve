// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CopyCodeComponent } from './copy-code.component';

const render = async (writeText: () => Promise<void>) => {
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  const fixture = TestBed.createComponent(CopyCodeComponent);
  fixture.componentRef.setInput('code', 'ACME');
  fixture.detectChanges();
  const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="event-register-discount-copy"]');
  const click = async () => {
    button?.click();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
  };
  return { fixture, button, click };
};

describe('CopyCodeComponent', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('copies the code and says so until the code changes', async () => {
    const writeText = vi.fn(async () => undefined);
    const { fixture, button, click } = await render(writeText);
    await click();
    expect(writeText).toHaveBeenCalledWith('ACME');
    expect(button?.textContent?.trim()).toBe('Copied');
    fixture.componentRef.setInput('code', 'OTHER');
    fixture.detectChanges();
    expect(button?.textContent?.trim()).toBe('Copy code');
  });

  it('keeps offering Copy when the clipboard is refused', async () => {
    const { button, click } = await render(vi.fn(async () => Promise.reject(new Error('denied'))));
    await click();
    expect(button?.textContent?.trim()).toBe('Copy code');
  });
});
