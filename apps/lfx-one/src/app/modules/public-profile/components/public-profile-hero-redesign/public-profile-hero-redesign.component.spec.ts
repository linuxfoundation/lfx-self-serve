// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PublicProfileBasic } from '@lfx-one/shared/interfaces';
import { describe, expect, it } from 'vitest';

import { PublicProfileHeroRedesignComponent } from './public-profile-hero-redesign.component';

@Component({
  selector: 'lfx-test-hero-host',
  imports: [PublicProfileHeroRedesignComponent],
  template: '<lfx-public-profile-hero-redesign [basic]="basic()" [about]="about()" />',
})
class HostComponent {
  public readonly basic = signal<PublicProfileBasic | null>(null);
  public readonly about = signal('');
}

const BASIC: PublicProfileBasic = {
  Name: 'Ada Lovelace',
  Title: 'Engineer',
  AccountName: 'Acme Motors',
  AccountLogoURL: 'https://logos.example/acme.png',
  Bio: 'I build compilers.',
  GithubID: 'ada',
  LinkedInID: 'ada-lovelace',
};

describe('PublicProfileHeroRedesignComponent', () => {
  async function render(basic: PublicProfileBasic, about = '') {
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'browser' }] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.basic.set(basic);
    fixture.componentInstance.about.set(about);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    return { fixture, host, query: (testId: string) => host.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null };
  }

  it('shows the name, "Title at Company" with its logo, and the bio', async () => {
    const { query } = await render(BASIC);

    expect(query('hero-name')?.textContent?.trim()).toBe('Ada Lovelace');
    expect(query('hero-meta')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Engineer at Acme Motors');
    expect(query('hero-company-logo')?.getAttribute('src')).toBe('https://logos.example/acme.png');
    expect(query('hero-bio')?.textContent).toBe('I build compilers.');
  });

  it('links GitHub and LinkedIn by handle, and drops X and Share', async () => {
    const { host, query } = await render(BASIC);
    const github = query('hero-github')?.querySelector('a');
    const linkedIn = query('hero-linkedin')?.querySelector('a');

    expect(github?.getAttribute('href')).toBe('https://github.com/ada');
    expect(github?.getAttribute('aria-label')).toBe('GitHub: ada');
    expect(linkedIn?.getAttribute('href')).toBe('https://www.linkedin.com/in/ada-lovelace');
    expect(linkedIn?.getAttribute('aria-label')).toBe('LinkedIn: ada-lovelace');
    expect(host.querySelector('a[href*="twitter.com"]')).toBeNull();
    expect(host.textContent).not.toContain('Share');
  });

  it('names a LinkedIn profile given as a full URL by its vanity name', async () => {
    const { query } = await render({ ...BASIC, LinkedInID: 'https://www.linkedin.com/in/ada-l/' });

    expect(query('hero-linkedin')?.querySelector('a')?.getAttribute('aria-label')).toBe('LinkedIn: ada-l');
  });

  it('names a LinkedIn URL with a malformed escape as written, rather than breaking the hero', async () => {
    const { query } = await render({ ...BASIC, LinkedInID: 'https://www.linkedin.com/in/ada%zz/' });

    expect(query('hero-linkedin')?.querySelector('a')?.getAttribute('aria-label')).toBe('LinkedIn: ada%zz');
    expect(query('hero-name')?.textContent?.trim()).toBe('Ada Lovelace');
  });

  it('turns a LinkedIn value that is not a web address into a linkedin.com profile link', async () => {
    const { query } = await render({ ...BASIC, LinkedInID: 'javascript:alert(1)' });

    expect(query('hero-linkedin')?.querySelector('a')?.getAttribute('href')).toBe('https://www.linkedin.com/in/javascript%3Aalert(1)');
  });

  it('leaves the links out when there are none', async () => {
    const { query } = await render({ Name: 'Ada Lovelace' });

    expect(query('hero-actions')).toBeNull();
    expect(query('hero-meta')).toBeNull();
  });

  it('falls back from the uploaded photo to the logo, then to the person icon', async () => {
    const { fixture, query } = await render({ ...BASIC, avatarUrl: 'https://cdn.example/ada.png', LogoURL: 'https://cdn.example/logo.png' });
    expect(query('hero-avatar-image')?.getAttribute('src')).toBe('https://cdn.example/ada.png');

    query('hero-avatar-image')?.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(query('hero-avatar-image')?.getAttribute('src')).toBe('https://cdn.example/logo.png');

    query('hero-avatar-image')?.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(query('hero-avatar-image')).toBeNull();
    expect(query('hero-avatar-fallback')).not.toBeNull();
  });

  it('keeps a loaded logo when a late error arrives from the uploaded photo', async () => {
    const { fixture, query } = await render({ ...BASIC, avatarUrl: 'https://cdn.example/ada.png', LogoURL: 'https://cdn.example/logo.png' });
    const uploaded = query('hero-avatar-image');
    uploaded?.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(query('hero-avatar-image')?.getAttribute('src')).toBe('https://cdn.example/logo.png');

    // A replayed error from the replaced photo's element, after the swap to the logo.
    uploaded?.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(query('hero-avatar-image')?.getAttribute('src')).toBe('https://cdn.example/logo.png');
  });

  it('shows the person icon at once when the photo and the logo share a failing URL', async () => {
    const { fixture, query } = await render({ ...BASIC, avatarUrl: 'https://cdn.example/same.png', LogoURL: 'https://cdn.example/same.png' });

    query('hero-avatar-image')?.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(query('hero-avatar-image')).toBeNull();
    expect(query('hero-avatar-fallback')).not.toBeNull();
  });

  it('prefers the Bio over the legacy About', async () => {
    const { host, query } = await render(BASIC, '**Old** about');

    expect(query('hero-bio')?.textContent).toBe('I build compilers.');
    expect(host.querySelector('lfx-markdown-renderer')).toBeNull();
  });

  it('falls back to the legacy About when there is no Bio', async () => {
    const { query } = await render({ ...BASIC, Bio: '' }, '**Old** about');

    expect(query('hero-bio')?.querySelector('lfx-markdown-renderer')).not.toBeNull();
    expect(query('hero-bio')?.querySelector('lfx-markdown-renderer strong')?.textContent).toBe('Old');
    expect(query('hero-bio')?.textContent?.trim()).toBe('Old about');
  });

  it('treats a whitespace-only Bio as empty and shows the legacy About', async () => {
    const { query } = await render({ ...BASIC, Bio: '   ' }, 'Old about');

    expect(query('hero-bio')?.querySelector('lfx-markdown-renderer')).not.toBeNull();
    expect(query('hero-bio')?.textContent?.trim()).toBe('Old about');
  });

  it("keeps the Bio's line breaks", async () => {
    const bio = 'I build compilers.\n\nI also teach.';
    const { query } = await render({ ...BASIC, Bio: bio });

    expect(query('hero-bio')?.classList.contains('whitespace-pre-line')).toBe(true);
    expect(query('hero-bio')?.textContent).toBe(bio);
  });

  it('wraps a long unbroken name, title, company and Bio inside the hero', async () => {
    const long = 'x'.repeat(200);
    const { query } = await render({ ...BASIC, Name: long, Title: long, AccountName: long, Bio: `https://example.com/${long}` });

    expect(query('hero-name')?.classList.contains('[overflow-wrap:anywhere]')).toBe(true);
    for (const testId of ['hero-title', 'hero-company-name']) {
      expect(query(testId)?.classList.contains('min-w-0')).toBe(true);
      expect(query(testId)?.classList.contains('[overflow-wrap:anywhere]')).toBe(true);
    }
    expect(query('hero-bio')?.classList.contains('break-words')).toBe(true);
  });

  it('wraps a long unbroken legacy About inside the hero', async () => {
    const { query } = await render({ ...BASIC, Bio: '' }, `https://example.com/${'x'.repeat(200)}`);

    expect(query('hero-bio')?.classList.contains('hero-about')).toBe(true);
    expect(query('hero-bio')?.classList.contains('break-words')).toBe(true);
  });

  it('shows no bio block when there is neither a Bio nor an About', async () => {
    const { query } = await render({ ...BASIC, Bio: '' });

    expect(query('hero-bio')).toBeNull();
  });

  it('shows the person icon when there is no photo', async () => {
    const { query } = await render({ Name: 'Ada Lovelace' });

    expect(query('hero-avatar-fallback')?.getAttribute('aria-label')).toBe('No profile photo');
  });
});
