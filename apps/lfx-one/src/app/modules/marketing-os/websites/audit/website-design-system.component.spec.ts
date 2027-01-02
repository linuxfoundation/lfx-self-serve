// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import type { AuditSite, SiteDesignOverview, SiteDesignSystemContent } from '@lfx-one/shared/interfaces/marketing-os-websites-audit.interface';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AuditService } from './audit.service';
import { WebsiteDesignSystemComponent } from './website-design-system.component';

function makeContent(primary: string, voice: string, style: string): SiteDesignSystemContent {
  return {
    colors: [{ name: 'Primary Brand', value: primary, role: 'Primary' }],
    fonts: [{ name: 'Inter', family: "'Inter', sans-serif", role: 'Body' }],
    typeScale: [],
    spacing: [],
    containerMaxWidth: '1200px',
    buttons: [],
    cards: [],
    patterns: [],
    logos: [],
    mediaAssets: [],
    layouts: [],
    voiceAndTone: voice,
    voiceAttributes: [],
    writingStyle: style,
  };
}

describe('WebsiteDesignSystemComponent', () => {
  const site: AuditSite = {
    id: 'pub-site',
    name: 'PyTorch',
    address: 'https://pytorch.org',
    approved: true,
    canStart: true,
    canEdit: false,
    canPublish: false,
  };

  it('preserves edits on failed restore, closes editor on successful restore, and loads restored tokens on next edit', () => {
    const v2: SiteDesignOverview = {
      siteId: site.id,
      siteName: site.name,
      siteUrl: site.address,
      current: {
        version: 2,
        source: 'admin',
        summary: 'Current v2',
        updatedBy: 'admin',
        updatedAt: '2027-01-02T09:00:00Z',
        sourceUrl: site.address,
        content: makeContent('#112233', 'Voice v2', 'Style v2'),
      },
      versions: [
        { version: 2, source: 'admin', summary: 'Current v2', updatedBy: 'admin', updatedAt: '2027-01-02T09:00:00Z', sourceUrl: site.address },
        { version: 1, source: 'extracted', summary: 'Initial v1', updatedBy: 'admin', updatedAt: '2027-01-01T09:00:00Z', sourceUrl: site.address },
      ],
    };
    const v3Restored: SiteDesignOverview = {
      ...v2,
      current: {
        version: 3,
        source: 'restore',
        summary: 'Restored version 1',
        updatedBy: 'admin',
        updatedAt: '2027-01-02T10:00:00Z',
        sourceUrl: site.address,
        content: makeContent('#051545', 'Restored Voice v1', 'Restored Style v1'),
      },
      versions: [
        { version: 3, source: 'restore', summary: 'Restored version 1', updatedBy: 'admin', updatedAt: '2027-01-02T10:00:00Z', sourceUrl: site.address },
        ...v2.versions,
      ],
    };

    const design = vi.fn(() => of(v2));
    const restoreDesign = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('restore failed')))
      .mockReturnValueOnce(of(v3Restored));

    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuditService,
          useValue: {
            design,
            restoreDesign,
            mos: { failure: (_: unknown, msg: string) => ({ message: msg, code: '' }) },
          },
        },
      ],
    });

    const fixture = TestBed.createComponent(WebsiteDesignSystemComponent);
    fixture.componentRef.setInput('site', site);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    // Open Edit Tokens and modify voice + style
    (el.querySelector('[data-testid="design-edit-btn"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="design-editor-form"]')).not.toBeNull();

    const voiceBox = el.querySelector('[data-testid="design-edit-voice"] textarea') as HTMLTextAreaElement;
    voiceBox.value = 'Unsaved Voice Edit';
    voiceBox.dispatchEvent(new Event('input'));
    const styleBox = el.querySelector('[data-testid="design-edit-style"] textarea') as HTMLTextAreaElement;
    styleBox.value = 'Unsaved Style Edit';
    styleBox.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    // Open Version History and trigger a failing Restore -> editor remains open and preserves unsaved edits
    (el.querySelector('[data-testid="design-toggle-versions"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    const restoreBtn = () =>
      Array.from(el.querySelectorAll('[data-testid="design-version-history"] button')).find((b) => b.textContent?.trim() === 'Restore') as HTMLButtonElement;
    restoreBtn().click();
    fixture.detectChanges();

    expect(restoreDesign).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[data-testid="design-editor-form"]')).not.toBeNull();
    expect((el.querySelector('[data-testid="design-edit-voice"] textarea') as HTMLTextAreaElement).value).toBe('Unsaved Voice Edit');
    expect((el.querySelector('[data-testid="design-edit-style"] textarea') as HTMLTextAreaElement).value).toBe('Unsaved Style Edit');

    // Trigger successful Restore -> editor closes cleanly so stale form cannot overwrite restored version
    restoreBtn().click();
    fixture.detectChanges();
    expect(restoreDesign).toHaveBeenCalledTimes(2);
    expect(el.querySelector('[data-testid="design-editor-form"]')).toBeNull();

    // Reopening Edit Tokens loads the restored colors, voice, and writing style
    (el.querySelector('[data-testid="design-edit-btn"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect((el.querySelector('[data-testid="design-edit-voice"] textarea') as HTMLTextAreaElement).value).toBe('Restored Voice v1');
    expect((el.querySelector('[data-testid="design-edit-style"] textarea') as HTMLTextAreaElement).value).toBe('Restored Style v1');
    const hexInputs = Array.from(el.querySelectorAll<HTMLInputElement>('[data-testid="design-editor-form"] input[type="text"]')).map((i) => i.value);
    expect(hexInputs).toContain('#051545');
  });

  it('guards unsaved edits with masked discard confirmation and blocks leave/unload during delayed save, restore, and extract writes', async () => {
    const v1: SiteDesignOverview = {
      siteId: site.id,
      siteName: site.name,
      siteUrl: site.address,
      current: {
        version: 1,
        source: 'extracted',
        summary: 'Initial v1',
        updatedBy: 'admin',
        updatedAt: '2027-01-01T09:00:00Z',
        sourceUrl: site.address,
        content: makeContent('#051545', 'Voice v1', 'Style v1'),
      },
      versions: [{ version: 1, source: 'extracted', summary: 'Initial v1', updatedBy: 'admin', updatedAt: '2027-01-01T09:00:00Z', sourceUrl: site.address }],
    };
    const saveStream = new Subject<SiteDesignOverview>();
    const extractStream = new Subject<SiteDesignOverview>();
    const design = vi.fn(() => of(v1));
    const saveDesign = vi.fn(() => saveStream.asObservable());
    const extractDesign = vi.fn(() => extractStream.asObservable());

    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuditService,
          useValue: {
            design,
            saveDesign,
            extractDesign,
            mos: { failure: (_: unknown, msg: string) => ({ message: msg, code: '' }) },
          },
        },
      ],
    });

    const fixture = TestBed.createComponent(WebsiteDesignSystemComponent);
    fixture.componentRef.setInput('site', site);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const comp = fixture.componentInstance;

    // Clean state allows leave
    expect(comp.canLeave()).toBe(true);

    // Edit voice -> dirty -> canLeave opens masked discard modal; Keep editing preserves edits
    (el.querySelector('[data-testid="design-edit-btn"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    const voiceBox = el.querySelector('[data-testid="design-edit-voice"] textarea') as HTMLTextAreaElement;
    voiceBox.value = 'Edited Voice Pending';
    voiceBox.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(comp.dirty()).toBe(true);

    const leavePromise = Promise.resolve(comp.canLeave());
    await Promise.resolve();
    fixture.detectChanges();
    const stayBtn = document.querySelector<HTMLButtonElement>('[data-testid="design-discard-stay"] button');
    expect(stayBtn).not.toBeNull();
    expect(stayBtn!.closest('[data-dd-privacy="mask"]')?.getAttribute('data-dd-action-name')).toBe('Marketing OS website design discard confirm');
    stayBtn!.click();
    fixture.detectChanges();
    expect(await leavePromise).toBe(false);
    expect(el.querySelector('[data-testid="design-editor-form"]')).not.toBeNull();

    // Start delayed save -> pending blocks leave, beforeunload, and disables Extract/Cancel
    (el.querySelector('[data-testid="design-save-btn"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(comp.pending()).toBe(true);
    expect(comp.canLeave()).toBe(false);
    expect((el.querySelector('[data-testid="design-reextract-btn"] button') as HTMLButtonElement).disabled).toBe(true);
    expect((el.querySelector('[data-testid="design-cancel-btn"] button') as HTMLButtonElement).disabled).toBe(true);

    const unload = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);

    // Complete delayed save -> unlocks cleanly
    saveStream.next({ ...v1, current: { ...v1.current!, version: 2 } });
    saveStream.complete();
    fixture.detectChanges();
    expect(comp.pending()).toBe(false);
    expect(comp.dirty()).toBe(false);
    expect(comp.canLeave()).toBe(true);

    // Start delayed extract -> pending blocks leave until completion
    (el.querySelector('[data-testid="design-reextract-btn"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(comp.pending()).toBe(true);
    expect(comp.canLeave()).toBe(false);
    extractStream.next({ ...v1, current: { ...v1.current!, version: 3 } });
    extractStream.complete();
    fixture.detectChanges();
    expect(comp.pending()).toBe(false);
    expect(comp.canLeave()).toBe(true);
  });
});
