// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UiAvatarComponent } from './avatar.component';

@Component({
  selector: 'lfx-ui-avatar-test-host',
  imports: [UiAvatarComponent],
  template: `<lfx-ui-avatar name="Maria Santos" placeholder />`,
})
class TestHostComponent {}

describe('UiAvatarComponent', () => {
  let fixture: ComponentFixture<UiAvatarComponent>;
  let host: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [UiAvatarComponent, TestHostComponent] }).compileComponents();
    fixture = TestBed.createComponent(UiAvatarComponent);
    host = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('name', 'Maria Santos');
    await fixture.whenStable();
  });

  const initials = () => host.querySelector('[data-testid="ui-avatar-initials"]')?.textContent?.trim();

  it('is a 32px accent-200 circle with accent-800 initials and no ring by default', () => {
    expect(host.style.width).toBe('32px');
    expect(host.style.height).toBe('32px');
    expect(host.className).toContain('rounded-ui-full');
    expect(host.className).toContain('bg-ui-accent-200');
    expect(host.className).toContain('text-ui-accent-800');
    expect(host.className).not.toContain('edge');
    expect(host.className).not.toContain('ring-');
  });

  it('is an image named by the literal name', () => {
    expect(host.getAttribute('role')).toBe('img');
    expect(host.getAttribute('aria-label')).toBe('Maria Santos');
    expect(host.getAttribute('title')).toBe('Maria Santos');
    expect(host.getAttribute('aria-hidden')).toBeNull();
  });

  it('derives two initials from the first two words', () => {
    expect(initials()).toBe('MS');
  });

  it('sets the initials size and weight for a dense table avatar', async () => {
    expect(host.style.fontSize).toBe(`${32 * 0.38}px`);
    expect(host.className).toContain('font-medium');

    fixture.componentRef.setInput('initialsSize', 11);
    fixture.componentRef.setInput('initialsWeight', 'semibold');
    await fixture.whenStable();

    expect(host.style.fontSize).toBe('11px');
    expect(host.className).toContain('font-semibold');
    expect(host.className).not.toContain('font-medium');
  });

  describe('logo shape', () => {
    beforeEach(async () => {
      fixture.componentRef.setInput('name', 'Acme Motors');
      fixture.componentRef.setInput('shape', 'logo');
      fixture.componentRef.setInput('size', 24);
      await fixture.whenStable();
    });

    it('is a white 24px box with a slate-200 border, 6px corners and 4px padding, whatever the tone or theme', async () => {
      fixture.componentRef.setInput('tone', 'accent');
      await fixture.whenStable();

      expect(host.style.width).toBe('24px');
      for (const token of ['rounded-[6px]', 'border', 'border-[color:var(--ui-slate-200)]', 'bg-ui-white', 'p-[4px]']) {
        expect(host.className).toContain(token);
      }
      expect(host.className).not.toContain('bg-ui-accent-600');
    });

    it('falls back to the first letter at 10px semibold slate-600, the same in both themes', () => {
      expect(initials()).toBe('A');
      expect(host.style.fontSize).toBe('10px');
      expect(host.className).toContain('text-[color:var(--ui-slate-600)]');
      expect(host.className).toContain('font-semibold');
    });

    it('contains the logo image instead of covering the box', async () => {
      fixture.componentRef.setInput('src', 'https://example.com/logo.png');
      await fixture.whenStable();

      const img = host.querySelector('[data-testid="ui-avatar-image"]') as HTMLElement;
      expect(img.className).toContain('object-contain');
      expect(img.className).toContain('inset-[4px]');
      expect(img.className).not.toContain('object-cover');
      expect(img.className).not.toContain('rounded-[inherit]');
      expect(img.getAttribute('alt')).toBe('');
    });

    it('shows a building glyph for a blank name', async () => {
      fixture.componentRef.setInput('name', '');
      await fixture.whenStable();

      expect(host.querySelector('[data-testid="ui-avatar-fallback"]')?.className).toContain('fa-building');
    });
  });

  it('takes the first two letters of a single word', async () => {
    fixture.componentRef.setInput('name', 'octocat');
    await fixture.whenStable();

    expect(initials()).toBe('OC');
  });

  it('takes initials by code point, not by UTF-16 unit', async () => {
    fixture.componentRef.setInput('name', '😀 Zed');
    await fixture.whenStable();
    expect(initials()).toBe('😀Z');

    fixture.componentRef.setInput('name', '😀😎');
    await fixture.whenStable();
    expect(initials()).toBe('😀😎');
  });

  it('uses the initials override', async () => {
    fixture.componentRef.setInput('initials', '+14');
    await fixture.whenStable();

    expect(initials()).toBe('+14');
    expect(parseFloat(host.style.fontSize)).toBeCloseTo(10.24, 2);
  });

  it('scales a single-digit overflow tile to 32% of the size', async () => {
    fixture.componentRef.setInput('initials', '+4');
    await fixture.whenStable();

    expect(parseFloat(host.style.fontSize)).toBeCloseTo(10.24, 2);
  });

  it('scales the text to 38% of the size', async () => {
    fixture.componentRef.setInput('size', 48);
    await fixture.whenStable();

    expect(parseFloat(host.style.fontSize)).toBeCloseTo(18.24, 2);
  });

  it.each([
    ['accent', 'bg-ui-accent-600'],
    ['feature', 'bg-ui-feature-600'],
    ['success', 'bg-ui-success-600'],
    ['warning', 'bg-ui-warning-600'],
    ['danger', 'bg-ui-danger-600'],
  ] as const)('tints the %s tone with %s, white text and no ring', async (tone, fill) => {
    fixture.componentRef.setInput('tone', tone);
    await fixture.whenStable();

    expect(host.className).toContain(fill);
    expect(host.className).toContain('text-ui-white');
    expect(host.className).not.toContain('ring-');
  });

  it('has 8px corners in the rounded shape', async () => {
    fixture.componentRef.setInput('shape', 'rounded');
    await fixture.whenStable();

    expect(host.className).toContain('rounded-[8px]');
    expect(host.className).not.toContain('rounded-ui-full');
  });

  it('shows the photo and hides the initials', async () => {
    fixture.componentRef.setInput('src', 'https://example.com/maria.png');
    await fixture.whenStable();

    const img = host.querySelector('img');
    expect(img?.getAttribute('src')).toBe('https://example.com/maria.png');
    expect(img?.getAttribute('alt')).toBe('');
    expect(initials()).toBeUndefined();
    expect(host.className).toContain('bg-ui-neutral-100');
    expect(host.className).not.toContain('bg-ui-accent-200');
    // Laid over the box rather than in its grid, so a tall photo can't stretch the circle (#6290).
    expect(img?.className).toContain('absolute');
    expect(img?.className).toContain('inset-0');
    expect(img?.className).toContain('object-cover');
  });

  it('falls back to the initials when the photo fails to load', async () => {
    fixture.componentRef.setInput('src', 'https://example.com/broken.png');
    await fixture.whenStable();

    host.querySelector('img')?.dispatchEvent(new Event('error'));
    await fixture.whenStable();

    expect(host.querySelector('img')).toBeNull();
    expect(initials()).toBe('MS');
    expect(host.className).toContain('bg-ui-accent-200');
  });

  it('tries a new photo after the old one failed', async () => {
    fixture.componentRef.setInput('src', 'https://example.com/broken.png');
    await fixture.whenStable();
    host.querySelector('img')?.dispatchEvent(new Event('error'));
    await fixture.whenStable();

    fixture.componentRef.setInput('src', 'https://example.com/fixed.png');
    await fixture.whenStable();

    expect(host.querySelector('img')?.getAttribute('src')).toBe('https://example.com/fixed.png');
  });

  it('keys the failure to the URL, so a new photo gets its own load and the failed one stays hidden', async () => {
    fixture.componentRef.setInput('src', 'https://example.com/broken.png');
    await fixture.whenStable();
    host.querySelector('img')?.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(initials()).toBe('MS');

    fixture.componentRef.setInput('src', 'https://example.com/fixed.png');
    await fixture.whenStable();
    expect(host.querySelector('img')?.getAttribute('src')).toBe('https://example.com/fixed.png');

    fixture.componentRef.setInput('src', 'https://example.com/broken.png');
    await fixture.whenStable();
    expect(host.querySelector('img')).toBeNull();
    expect(initials()).toBe('MS');
  });

  it('shows the icon instead of the initials when there is no photo', async () => {
    fixture.componentRef.setInput('icon', 'fa-light fa-cube');
    await fixture.whenStable();

    expect(host.querySelector('[data-testid="ui-avatar-icon"]')?.classList.contains('fa-cube')).toBe(true);
    expect(initials()).toBeUndefined();
  });

  it('shows a hidden person glyph when no initials can be derived, and stays unnamed', async () => {
    fixture.componentRef.setInput('name', '   ');
    await fixture.whenStable();

    const glyph = host.querySelector('[data-testid="ui-avatar-fallback"]');
    expect(glyph?.classList.contains('fa-user')).toBe(true);
    expect(glyph?.getAttribute('aria-hidden')).toBe('true');
    expect(initials()).toBeUndefined();
    expect(host.getAttribute('role')).toBeNull();
    expect(host.getAttribute('aria-label')).toBeNull();
  });

  it('keeps the initials, icon and override ahead of the person glyph', async () => {
    expect(host.querySelector('[data-testid="ui-avatar-fallback"]')).toBeNull();

    fixture.componentRef.setInput('name', '');
    fixture.componentRef.setInput('icon', 'fa-light fa-cube');
    await fixture.whenStable();

    expect(host.querySelector('[data-testid="ui-avatar-icon"]')?.classList.contains('fa-cube')).toBe(true);
    expect(host.querySelector('[data-testid="ui-avatar-fallback"]')).toBeNull();

    fixture.componentRef.setInput('icon', '');
    fixture.componentRef.setInput('initials', '+4');
    await fixture.whenStable();

    expect(initials()).toBe('+4');
    expect(host.querySelector('[data-testid="ui-avatar-fallback"]')).toBeNull();
  });

  it('pins the provider badge at 26% of the size', async () => {
    expect(host.querySelector('[data-testid="ui-avatar-badge"]')).toBeNull();

    fixture.componentRef.setInput('badgeIcon', 'fa-brands fa-github');
    await fixture.whenStable();

    const badge = host.querySelector<HTMLElement>('[data-testid="ui-avatar-badge"]');
    expect(parseFloat(badge?.style.fontSize ?? '0')).toBeCloseTo(8.32, 2);
    expect(badge?.querySelector('i')?.classList.contains('fa-github')).toBe(true);
  });

  it('pins a 14px status circle to the top right, tinted by tone, and keeps the provider badge', async () => {
    fixture.componentRef.setInput('badgeIcon', 'fa-brands fa-github');
    fixture.componentRef.setInput('status', { icon: 'fa-solid fa-check', tone: 'accent', label: 'RSVP: Yes' });
    await fixture.whenStable();

    const status = host.querySelector<HTMLElement>('[data-testid="ui-avatar-status"]');
    expect(status?.className).toContain('-top-[3px]');
    expect(status?.className).toContain('-right-[3px]');
    expect(status?.className).toContain('h-[14px]');
    expect(status?.className).toContain('bg-ui-accent-500');
    expect(status?.className).toContain('ring-ui-background-100');
    expect(status?.querySelector('i')?.classList.contains('fa-check')).toBe(true);
    expect(host.querySelector('[data-testid="ui-avatar-badge"]')).not.toBeNull();

    fixture.componentRef.setInput('status', { icon: 'fa-light fa-clock', tone: 'neutral', label: 'RSVP: No response' });
    await fixture.whenStable();
    expect(host.querySelector('[data-testid="ui-avatar-status"]')?.className).toContain('bg-ui-neutral-500');
    // A light glyph is thickened to the regular weight, which the icon kit lacks.
    expect(host.querySelector('[data-testid="ui-avatar-status"] i')?.classList).toContain('[&.fa-light]:[-webkit-text-stroke-width:0.03em]');

    fixture.componentRef.setInput('status', { icon: 'fa-solid fa-question', tone: 'warning', label: 'RSVP: Maybe' });
    await fixture.whenStable();
    expect([...(host.querySelector('[data-testid="ui-avatar-status"]')?.classList ?? [])]).toEqual(
      expect.arrayContaining(['bg-ui-warning-500', 'text-ui-white'])
    );
  });

  it('adds the status label to the accessible name and keeps the name as the title', async () => {
    fixture.componentRef.setInput('status', { icon: 'fa-solid fa-check', tone: 'accent', label: 'RSVP: Yes' });
    await fixture.whenStable();

    expect(host.getAttribute('aria-label')).toBe('Maria Santos, RSVP: Yes');
    expect(host.getAttribute('title')).toBe('Maria Santos');
    // An empty title on the circle stops the name tooltip from doubling up with the status tooltip.
    expect(host.querySelector('[data-testid="ui-avatar-status"]')?.getAttribute('title')).toBe('');
  });

  it('still announces the status of a decorative avatar', async () => {
    fixture.componentRef.setInput('decorative', true);
    fixture.componentRef.setInput('status', { icon: 'fa-solid fa-xmark', tone: 'neutral', label: 'Absent' });
    await fixture.whenStable();

    expect(host.getAttribute('aria-hidden')).toBeNull();
    expect(host.getAttribute('role')).toBe('img');
    expect(host.getAttribute('aria-label')).toBe('Absent');
    expect(host.getAttribute('title')).toBeNull();
  });

  it('renders a hidden shimmer shell as a placeholder', async () => {
    fixture.componentRef.setInput('placeholder', true);
    await fixture.whenStable();

    expect(host.querySelector('lfx-ui-skeleton')).not.toBeNull();
    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(host.getAttribute('role')).toBeNull();
    expect(host.textContent?.trim()).toBe('');
  });

  it('turns placeholder on from a bare attribute', async () => {
    const hosted = TestBed.createComponent(TestHostComponent);
    await hosted.whenStable();

    const avatar = (hosted.nativeElement as HTMLElement).querySelector('lfx-ui-avatar');
    expect(avatar?.querySelector('lfx-ui-skeleton')).not.toBeNull();
    expect(avatar?.getAttribute('aria-hidden')).toBe('true');
  });

  it('hides a decorative avatar from assistive technology', async () => {
    fixture.componentRef.setInput('decorative', true);
    await fixture.whenStable();

    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(host.getAttribute('role')).toBeNull();
    expect(host.getAttribute('aria-label')).toBeNull();
  });

  it('adds a background ring when stacked', async () => {
    fixture.componentRef.setInput('stacked', true);
    await fixture.whenStable();

    expect(host.className).toContain('ring-ui-background-100');
  });

  describe('after hydration', () => {
    const completeDescriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'complete');
    const decodeDescriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'decode');

    const stubImage = (decode: () => Promise<void>) => {
      Object.defineProperty(HTMLImageElement.prototype, 'complete', { configurable: true, get: () => true });
      Object.defineProperty(HTMLImageElement.prototype, 'decode', { configurable: true, value: decode });
    };

    const render = async (): Promise<HTMLElement> => {
      const hydrated = TestBed.createComponent(UiAvatarComponent);
      hydrated.componentRef.setInput('name', 'Maria Santos');
      hydrated.componentRef.setInput('src', 'https://example.com/maria.svg');
      await hydrated.whenStable();
      await Promise.resolve();
      await hydrated.whenStable();
      return hydrated.nativeElement as HTMLElement;
    };

    afterEach(() => {
      const restore = (key: string, descriptor?: PropertyDescriptor) =>
        descriptor ? Object.defineProperty(HTMLImageElement.prototype, key, descriptor) : Reflect.deleteProperty(HTMLImageElement.prototype, key);
      restore('complete', completeDescriptor);
      restore('decode', decodeDescriptor);
    });

    it('keeps an already loaded photo that decodes', async () => {
      const decode = vi.fn().mockResolvedValue(undefined);
      stubImage(decode);

      const el = await render();

      expect(decode).toHaveBeenCalledTimes(1);
      expect(el.querySelector('img')).not.toBeNull();
    });

    it('falls back to the initials only when the decode rejects', async () => {
      stubImage(vi.fn().mockRejectedValue(new Error('broken')));

      const el = await render();

      expect(el.querySelector('img')).toBeNull();
      expect(el.querySelector('[data-testid="ui-avatar-initials"]')?.textContent?.trim()).toBe('MS');
    });

    it('ignores a decode that the src changed under, so the first photo can still load later', async () => {
      let reject: (reason: Error) => void = () => undefined;
      stubImage(() => new Promise<void>((_, rej) => (reject = rej)));
      const hydrated = TestBed.createComponent(UiAvatarComponent);
      const el = hydrated.nativeElement as HTMLElement;
      hydrated.componentRef.setInput('name', 'Maria Santos');
      hydrated.componentRef.setInput('src', 'https://example.com/a.png');
      await hydrated.whenStable();

      hydrated.componentRef.setInput('src', 'https://example.com/b.png');
      await hydrated.whenStable();
      reject(new Error('superseded'));
      await Promise.resolve();
      await hydrated.whenStable();

      hydrated.componentRef.setInput('src', 'https://example.com/a.png');
      await hydrated.whenStable();
      expect(el.querySelector('img')?.getAttribute('src')).toBe('https://example.com/a.png');
    });
  });
});
