// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingHostKeyComponent } from './meeting-host-key.component';

describe('MeetingHostKeyComponent', () => {
  let fixture: ComponentFixture<MeetingHostKeyComponent>;
  let writeText: ReturnType<typeof vi.fn>;
  let copy: ReturnType<typeof vi.fn>;
  let show: ReturnType<typeof vi.fn>;

  const find = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const button = (testId: string): HTMLButtonElement => find(testId)?.querySelector('button') as HTMLButtonElement;
  const render = async (compact = false): Promise<void> => {
    fixture = TestBed.createComponent(MeetingHostKeyComponent);
    fixture.componentRef.setInput('hostKey', '482193');
    fixture.componentRef.setInput('compact', compact);
    await fixture.whenStable();
  };
  /** Clicks the button and says whether the click reached the component's host. */
  const click = async (testId: string): Promise<boolean> => {
    let bubbled = false;
    const listener = (): void => {
      bubbled = true;
    };
    fixture.nativeElement.addEventListener('click', listener);
    button(testId).click();
    fixture.nativeElement.removeEventListener('click', listener);
    await fixture.whenStable();
    await Promise.resolve();
    return bubbled;
  };

  beforeEach(() => {
    writeText = vi.fn().mockResolvedValue(undefined);
    copy = vi.fn().mockReturnValue(true);
    show = vi.fn();
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    TestBed.configureTestingModule({
      providers: [
        { provide: Clipboard, useValue: { copy } },
        { provide: UiToastService, useValue: { show } },
      ],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('full section', () => {
    beforeEach(() => render());

    it('hides the key by default behind a pressed-state eye toggle', () => {
      expect(find('meeting-host-key-value')?.textContent?.trim()).toBe('******');
      expect(button('meeting-host-key-toggle').getAttribute('aria-pressed')).toBe('false');
      expect(button('meeting-host-key-toggle').getAttribute('aria-label')).toBe('Show host key');
      expect(find('meeting-host-key-toggle')?.querySelector('i')?.classList).toContain('fa-eye');
      expect(find('meeting-host-key-steps')?.querySelectorAll('li').length).toBe(3);
      expect(find('meeting-host-key-announce')?.getAttribute('aria-live')).toBe('polite');
      expect(find('meeting-host-key-announce')?.textContent?.trim()).toBe('');
    });

    it('shows and announces the key with an eye-slash icon under the same label, and masks it again when another key arrives', async () => {
      await click('meeting-host-key-toggle');

      expect(find('meeting-host-key-value')?.textContent?.trim()).toBe('482193');
      expect(find('meeting-host-key-announce')?.textContent?.trim()).toBe('Host key 482193');
      expect(button('meeting-host-key-toggle').getAttribute('aria-pressed')).toBe('true');
      expect(button('meeting-host-key-toggle').getAttribute('aria-label')).toBe('Show host key');
      expect(find('meeting-host-key-toggle')?.querySelector('i')?.classList).toContain('fa-eye-slash');

      fixture.componentRef.setInput('hostKey', '551208');
      await fixture.whenStable();

      expect(find('meeting-host-key-value')?.textContent?.trim()).toBe('******');
      expect(find('meeting-host-key-announce')?.textContent?.trim()).toBe('');
    });

    it('labels its buttons with the uikit tooltip rather than a native title', () => {
      for (const testId of ['meeting-host-key-toggle', 'meeting-host-key-copy']) {
        expect(find(testId)?.hasAttribute('title')).toBe(false);
        expect(button(testId).hasAttribute('title')).toBe(false);
      }
    });

    it('copies the real key while hidden, without reaching a clickable parent', async () => {
      const bubbled = await click('meeting-host-key-copy');

      expect(writeText).toHaveBeenCalledWith('482193');
      expect(show).toHaveBeenCalledWith({ variant: 'dark', message: 'Meeting host key copied to clipboard' });
      expect(bubbled).toBe(false);
    });

    it('reveals the key and asks for a manual copy without the Clipboard API', async () => {
      vi.stubGlobal('navigator', {});

      await click('meeting-host-key-copy');
      await fixture.whenStable();

      expect(find('meeting-host-key-value')?.textContent?.trim()).toBe('482193');
      expect(show).toHaveBeenCalledWith({ variant: 'dark', message: 'Press ⌘C / Ctrl+C to copy' });
    });
  });

  describe('compact button', () => {
    beforeEach(() => render(true));

    it('never shows the key, and links its tooltip to the button', () => {
      const tooltip = find('meeting-host-key-tooltip');

      expect(fixture.nativeElement.textContent).not.toContain('482193');
      expect(button('meeting-host-key-compact').textContent?.trim()).toBe('Host key');
      expect(tooltip?.getAttribute('role')).toBe('tooltip');
      expect(button('meeting-host-key-compact').getAttribute('aria-describedby')).toBe(tooltip?.id);
      expect(tooltip?.textContent).toContain('Copy host key');
    });

    it('stays reachable by the pointer, and a click on it does not reach a clickable parent', () => {
      const tooltip = find('meeting-host-key-tooltip') as HTMLElement;
      const parentClick = vi.fn();
      document.addEventListener('click', parentClick);

      tooltip.click();

      expect(tooltip.classList).not.toContain('pointer-events-none');
      expect(Array.from(tooltip.classList)).toEqual(expect.arrayContaining(['before:top-full', 'before:h-[8px]', 'group-hover/hk:visible']));
      expect(parentClick).not.toHaveBeenCalled();
      document.removeEventListener('click', parentClick);
    });

    it('copies the key on click without reaching a clickable parent', async () => {
      const bubbled = await click('meeting-host-key-compact');

      expect(writeText).toHaveBeenCalledWith('482193');
      expect(show).toHaveBeenCalledWith({ variant: 'dark', message: 'Meeting host key copied to clipboard' });
      expect(bubbled).toBe(false);
    });

    it('falls back to a hidden-field copy without the Clipboard API, and says when that fails too', async () => {
      vi.stubGlobal('navigator', {});
      await click('meeting-host-key-compact');
      expect(copy).toHaveBeenCalledWith('482193');
      expect(show).toHaveBeenLastCalledWith({ variant: 'dark', message: 'Meeting host key copied to clipboard' });

      copy.mockReturnValue(false);
      await click('meeting-host-key-compact');
      expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ variant: 'error', message: 'Copy failed' }));
    });

    it('hides the tooltip on Escape until the pointer leaves', async () => {
      const host = fixture.nativeElement as HTMLElement;
      host.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await fixture.whenStable();
      expect(find('meeting-host-key-tooltip')?.classList).toContain('!invisible');

      host.dispatchEvent(new Event('pointerleave'));
      await fixture.whenStable();
      expect(find('meeting-host-key-tooltip')?.classList).not.toContain('!invisible');
    });

    it('marks the host while the tooltip is dismissed, so a parent can drop its raised stacking', async () => {
      const host = fixture.nativeElement as HTMLElement;
      expect(host.hasAttribute('data-tooltip-dismissed')).toBe(false);

      host.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await fixture.whenStable();
      expect(host.hasAttribute('data-tooltip-dismissed')).toBe(true);

      host.dispatchEvent(new Event('focusout'));
      await fixture.whenStable();
      expect(host.hasAttribute('data-tooltip-dismissed')).toBe(false);
    });
  });
});
