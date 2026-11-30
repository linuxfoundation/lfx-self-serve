// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { PUBLIC_PROFILE_SECTION_COPY, PUBLIC_PROFILE_THEME_STORAGE_KEY } from '@lfx-one/shared/constants';
import { PublicProfile } from '@lfx-one/shared/interfaces';
import { TranscendService } from '@services/transcend.service';
import { UserService } from '@services/user.service';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { PublicProfileService } from '../services/public-profile.service';
import { PublicProfilePageComponent } from './public-profile-page.component';

const PROFILE: PublicProfile = {
  isPublic: true,
  basic: { Name: 'Ada Lovelace', Title: 'Engineer' },
  badges: [{ Image: 'https://images.example/badge.png', Url: 'https://www.credly.example/badges/b1' }],
  technical_contribution: { projects: [] },
  certification_activities: [{ Name: 'Kubernetes Admin' }],
  training_activities: [{ Name: 'Intro to Linux' }],
} as PublicProfile;

describe('PublicProfilePageComponent', () => {
  async function render(profile: PublicProfile = PROFILE, viewer: { signedIn: boolean; username: string | null } = { signedIn: true, username: 'grace' }) {
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ username: 'ada' })) } },
        { provide: PublicProfileService, useValue: { getPublicProfile: () => of(profile) } },
        { provide: TranscendService, useValue: { preferencesAvailable: false, showPreferences: () => undefined } },
        { provide: UserService, useValue: { authenticated: signal(viewer.signedIn), viewerUsername: signal(viewer.username) } },
      ],
    });
    const fixture = TestBed.createComponent(PublicProfilePageComponent);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    return { host, query: (testId: string) => host.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null };
  }

  it('stacks the blocks in one column under visitor-worded section headers', async () => {
    const { query } = await render();

    expect(query('public-profile-redesign')).not.toBeNull();
    expect(query('public-profile-recognitions-title')?.textContent?.trim()).toBe(PUBLIC_PROFILE_SECTION_COPY.recognitions);
    expect(query('public-profile-recognitions-description')?.textContent).toContain('this person');
    // The section header names the block; the Recognitions grid carries no heading of its own.
    expect(query('public-profile-badges')?.querySelector('h2')).toBeNull();
    expect(query('public-profile-footer')?.className).toContain('mt-[64px]');
  });

  it('leaves out a block with no data, with no gap where it would be', async () => {
    const { query } = await render();

    expect(query('public-profile-involvement')).toBeNull();
    expect(query('public-profile-blocks')?.children).toHaveLength(1);
    // Certifications and Training enrollment are not on the public page (#6092, #6423).
    expect(query('public-profile-certifications')).toBeNull();
    expect(query('public-profile-trainings')).toBeNull();
  });

  it('shows the projects as involvement pills under the section header, with no year select or list rows (#6093)', async () => {
    const year = (n: number) => ({ year: n, commits: 1, deleted: 0, added: 1, prs: 0, issues: 0 });
    const project = { Name: 'Kube', commits: 2, deleted: 0, added: 2, prs: 0, issues: 0, years: [year(2024), year(2025)] };
    const { query } = await render({ ...PROFILE, technical_contribution: { projects: [project] } } as PublicProfile);

    expect(query('public-profile-involvement-title')?.textContent?.trim()).toBe(PUBLIC_PROFILE_SECTION_COPY.involvement);
    expect(query('public-profile-project-0-name')?.textContent?.trim()).toBe('Kube');
    expect(query('contributions-year-select')).toBeNull();
    expect(query('contribution-project')).toBeNull();
  });

  it('renders light, then in the dark theme a visitor chose before', async () => {
    let { query } = await render();
    expect(query('public-profile-redesign')?.getAttribute('data-theme')).toBe('light');

    TestBed.resetTestingModule();
    localStorage.setItem(PUBLIC_PROFILE_THEME_STORAGE_KEY, 'dark');
    try {
      ({ query } = await render());
      expect(query('public-profile-redesign')?.getAttribute('data-theme')).toBe('dark');
    } finally {
      localStorage.removeItem(PUBLIC_PROFILE_THEME_STORAGE_KEY);
    }
  });

  it('shows a signed-out visitor the same page, with Sign in and Create LFX account returning to this profile', async () => {
    const { query } = await render(PROFILE, { signedIn: false, username: null });

    expect(query('public-profile-redesign')).not.toBeNull();
    expect(query('public-profile-recognitions')).not.toBeNull();
    expect(query('topbar-sign-in')?.querySelector('a')?.getAttribute('href')).toBe('/login?returnTo=%2Fu%2Fada');
    expect(query('topbar-create-account')?.querySelector('a')?.getAttribute('href')).toBe('/login?returnTo=%2Fu%2Fada');
    expect(query('topbar-manage')).toBeNull();
  });

  it('offers a signed-in viewer who isn’t the owner neither sign-in nor Manage my profile', async () => {
    const { query } = await render();

    expect(query('topbar-sign-in')).toBeNull();
    expect(query('topbar-manage')).toBeNull();
    expect(query('topbar-theme')).not.toBeNull();
  });

  it('offers the owner Manage my profile and speaks to them in the section copy', async () => {
    const { query } = await render(PROFILE, { signedIn: true, username: 'ADA' });

    expect(query('topbar-manage')?.querySelector('a')?.getAttribute('href')).toBe('/profile');
    expect(query('topbar-sign-in')).toBeNull();
    expect(query('public-profile-recognitions-description')?.textContent).toContain('you’ve earned');
  });
});
