// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MarketingOsService } from '@services/marketing-os.service';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MarketingOsSavedOutputsComponent } from './marketing-os-saved-outputs.component';

describe('MarketingOsSavedOutputsComponent', () => {
  it('refreshes the open Library on completion and cancels a stale next page', async () => {
    const earlier = new Subject<unknown>();
    const get = vi
      .fn()
      .mockReturnValueOnce(of({ items: [], nextCursor: 'older' }))
      .mockReturnValueOnce(earlier)
      .mockReturnValueOnce(of({ items: [{ kind: 'artifact', title: 'New draft', artifact: { artifactId: 'abcdefghijklmnopqrstu1' } }], nextCursor: null }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: MarketingOsService, useValue: { get, session: signal({ features: { documents: true } }), generation: signal(1) } },
      ],
    });
    const fixture = TestBed.createComponent(MarketingOsSavedOutputsComponent);
    fixture.componentRef.setInput('thread', 'example');
    fixture.componentRef.setInput('running', true);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    root.querySelector<HTMLButtonElement>('[data-testid="mos-more-outputs"] button')!.click();
    expect(earlier.observed).toBe(true);
    fixture.componentRef.setInput('running', false);
    await fixture.whenStable();
    expect(earlier.observed).toBe(false);
    expect(get).toHaveBeenLastCalledWith('/conversations/example/files', {});
    expect(root.textContent).toContain('New draft');
  });

  it('loads only the granted chat, ignores untrusted file links, and clears items on refusal', async () => {
    const get = vi
      .fn()
      .mockReturnValueOnce(
        of({
          items: [
            { kind: 'artifact', title: 'Invitation', artifact: { artifactId: 'abcdefghijklmnopqrstu1' } },
            { kind: 'artifact', title: 'Bad document', artifact: { artifactId: '../bad' } },
            {
              kind: 'file',
              createdAt: '2026-12-30',
              file: {
                attachmentId: '7dd855ee-9d4d-43cc-8b21-00b7ca12182d',
                mimeType: 'application/pdf',
                name: 'Programme.pdf',
                sizeBytes: 100,
                producer: 'bot',
                url: 'https://example.org/untrusted',
              },
            },
          ],
          nextCursor: 'next',
        })
      )
      .mockReturnValueOnce(throwError(() => ({ status: 403 })));
    const session = signal({ features: { documents: false, files: true } });
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: MarketingOsService, useValue: { get, session, generation: signal(1), failure: (error: unknown) => error } }],
    });
    const fixture = TestBed.createComponent(MarketingOsSavedOutputsComponent);
    fixture.componentRef.setInput('thread', 'test');
    fixture.componentRef.setInput('openSeparately', true);
    await fixture.whenStable();
    expect(get).not.toHaveBeenCalled();
    session.set({ features: { documents: true, files: true } });
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(get).toHaveBeenCalledWith('/conversations/test/files', {});
    expect(root.querySelector('a')?.getAttribute('target')).toBe('_blank');
    expect(root.querySelector('a')?.getAttribute('href')).toContain('/artifacts/abcdefghijklmnopqrstu1');
    expect(root.textContent).toContain('Programme.pdf');
    const masked = root.querySelector('a')?.closest('[data-dd-privacy="mask"]');
    expect(masked?.getAttribute('data-dd-action-name')).toBe('Marketing OS saved chat outputs');
    expect(masked?.querySelector('lfx-marketing-os-file-row')).toBeTruthy();
    expect(root.textContent).not.toContain('Bad document');
    expect(root.querySelector('a[href*="example.org"]')).toBeNull();
    expect(root.querySelector('[data-testid="mos-file-read"]')).toBeNull();
    root.querySelector<HTMLButtonElement>('[data-testid="mos-more-outputs"] button')!.click();
    await fixture.whenStable();
    expect(get).toHaveBeenLastCalledWith('/conversations/test/files', { cursor: 'next' });
    expect(root.textContent).not.toContain('Programme.pdf');
    expect(root.textContent).not.toContain('Invitation');
    expect(root.textContent).toContain('Try again');
  });
});
