// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Meeting, MeetingHomeRow } from '@lfx-one/shared/interfaces';
import { IntercomService } from '@services/intercom.service';
import { LensService } from '@services/lens.service';
import { UserService } from '@services/user.service';
import { OpenIntercomDirective } from '@shared/directives/open-intercom.directive';
import { FeatureFlagService } from '@services/feature-flag.service';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingPageTopBarComponent } from './meeting-page-top-bar.component';

@Component({
  selector: 'lfx-projected-title-host',
  imports: [MeetingPageTopBarComponent],
  template: `<lfx-meeting-page-top-bar [width]="1280" [revealAt]="110"><span data-testid="projected-title">Public Calendar</span></lfx-meeting-page-top-bar>`,
})
class ProjectedTitleHostComponent {}

const ROW = {
  key: '123-1700000000000',
  meeting: { id: '123', title: 'Weekly sync', project_name: 'Synthetic Project' } as Meeting,
  occurrence: null,
  title: 'Weekly sync',
  occurrenceId: null,
  startTime: '2023-11-14T22:13:20Z',
  durationMinutes: 30,
} as MeetingHomeRow;

describe('MeetingPageTopBarComponent', () => {
  let setLens: ReturnType<typeof vi.fn>;
  let open: ReturnType<typeof vi.fn>;
  const authenticated = signal(true);
  const profileRedesign = signal(false);

  const render = (): { el: HTMLElement; component: MeetingPageTopBarComponent } => {
    const fixture = TestBed.createComponent(MeetingPageTopBarComponent);
    fixture.componentRef.setInput('row', ROW);
    fixture.componentRef.setInput('past', true);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, component: fixture.componentInstance };
  };

  beforeEach(() => {
    setLens = vi.fn();
    open = vi.fn();
    authenticated.set(true);
    profileRedesign.set(false);
    TestBed.configureTestingModule({
      imports: [MeetingPageTopBarComponent],
      providers: [
        provideRouter([]),
        { provide: LensService, useValue: { setLens } },
        { provide: IntercomService, useValue: { shutdown: vi.fn() } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => profileRedesign } },
        {
          provide: UserService,
          useValue: { authenticated, user: signal({ name: 'Pat Viewer', email: 'pat.viewer@example.org' }), effectiveAvatarUrl: signal('') },
        },
      ],
    });
    TestBed.overrideComponent(MeetingPageTopBarComponent, { set: { providers: [{ provide: OpenIntercomDirective, useValue: { open } }] } });
  });

  it('draws the bare LF symbol inside the logo frame, so the frame is its only border', () => {
    const { el } = render();

    expect(el.querySelector('[data-testid="meeting-page-top-bar-logo-mark"]')?.getAttribute('src')).toBe('/images/logo_lf_symbol.svg');
  });

  it('shows the viewer and keeps the meeting line hidden until the page scrolls past its title', () => {
    const { el } = render();

    expect(el.querySelector('[data-testid="meeting-page-account"]')?.textContent).toContain('pat.viewer@example.org');
    const meeting = el.querySelector('[data-testid="meeting-page-top-bar-meeting"]') as HTMLElement;
    expect(meeting.textContent).toContain('Weekly sync');
    expect(meeting.textContent).toContain('Synthetic Project');
    expect(meeting.getAttribute('aria-hidden')).toBe('true');
    expect(meeting.hasAttribute('inert')).toBe(true);
    const account = el.querySelector('[data-testid="meeting-page-account"]') as HTMLElement;
    // The name labels the button only by reference, so it never sits in an unmasked attribute.
    expect(account.getAttribute('aria-label')).toBeNull();
    expect(
      account
        .getAttribute('aria-labelledby')!
        .split(' ')
        .map((id) => el.querySelector(`#${id}`)?.textContent?.trim())
    ).toEqual(['Pat Viewer', 'account menu']);
    expect(el.querySelector('#meeting-page-account-name')!.closest('[data-dd-privacy="mask"]')).not.toBeNull();
  });

  it('keeps the meeting page width by default', () => {
    const { el } = render();

    const bar = el.querySelector('[data-testid="meeting-page-top-bar"]')!.classList;
    expect(bar.contains('max-w-[1016px]')).toBe(true);
    expect(bar.contains('min-[1081px]:px-0')).toBe(true);
  });

  it('shows a projected compact title at the wide width once the page scrolls past revealAt', async () => {
    const fixture = TestBed.createComponent(ProjectedTitleHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const slot = el.querySelector('[data-testid="meeting-page-top-bar-meeting"]') as HTMLElement;

    const bar = el.querySelector('[data-testid="meeting-page-top-bar"]')!.classList;
    expect(bar.contains('max-w-[1280px]')).toBe(true);
    // Gutters stay until 1280 + 2 × 32px fits.
    expect(bar.contains('min-[1345px]:px-0')).toBe(true);
    expect(bar.contains('min-[1081px]:px-0')).toBe(false);
    expect(slot.querySelector('[data-testid="projected-title"]')?.textContent).toBe('Public Calendar');
    expect(slot.querySelector('[data-testid="meeting-page-top-bar-title"]')).toBeNull();
    expect(slot.getAttribute('aria-hidden')).toBe('true');

    const scrollY = vi.spyOn(window, 'scrollY', 'get').mockReturnValue(111);
    window.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();

    expect(slot.getAttribute('aria-hidden')).toBeNull();
    expect(slot.hasAttribute('inert')).toBe(false);
    scrollY.mockRestore();
  });

  it('opens My Meetings on the Me lens', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const { el } = render();

    (el.querySelector('[data-testid="meeting-page-my-meetings"] button') as HTMLButtonElement).click();

    expect(setLens).toHaveBeenCalledWith('me');
    expect(navigate).toHaveBeenCalledWith(['/meetings']);
  });

  it("opens Profile, and Settings where the app's account menu does: Account & Settings under the profile redesign", () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const { component } = render();
    const menu = component as unknown as { openProfile(): void; openSettings(): void };

    menu.openProfile();
    expect(navigate).toHaveBeenLastCalledWith(['/profile']);
    menu.openSettings();
    expect(navigate).toHaveBeenLastCalledWith(['/profile/settings']);
    profileRedesign.set(true);
    menu.openSettings();
    expect(navigate).toHaveBeenLastCalledWith(['/account']);
    expect(setLens).toHaveBeenCalledWith('me');
  });

  it('names the account menu pages as the Me card does under the profile redesign, and keeps the old labels without it', () => {
    const { el } = render();
    const trigger = el.querySelector('[data-testid="meeting-page-account"]') as HTMLButtonElement;
    // Opens the menu, reads its items, then closes it with a second click.
    const labels = (): string[] => {
      trigger.click();
      const items = Array.from(document.querySelectorAll('[data-testid="meeting-page-account-menu"] [data-testid^="meeting-page-account-"]'));
      trigger.click();
      return items.map((item) => item.textContent?.trim() ?? '');
    };

    expect(labels()).toEqual(['Profile & Account', 'Settings', 'Support', 'Sign out']);
    profileRedesign.set(true);
    expect(labels()).toEqual(['Profile', 'Account & Settings', 'Support', 'Sign out']);
  });

  it('opens support from the account menu without a click', () => {
    const { component } = render();

    (component as unknown as { openSupport(): void }).openSupport();

    expect(open).toHaveBeenCalledTimes(1);
  });

  it('offers a signed-out visitor Sign in and Create LFX account, both back to this page', () => {
    authenticated.set(false);
    vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue('/meetings/123?password=secret');
    const { el, component } = render();
    const view = component as unknown as { signIn(): void; signInUrl(): string };
    const signIn = vi.spyOn(view, 'signIn').mockImplementation(() => undefined);

    expect(el.querySelector('[data-testid="meeting-page-account"]')).toBeNull();
    expect(el.querySelector('[data-testid="meeting-page-signed-out"]')?.textContent).toContain('Sign in with your LFX account to join meetings');
    (el.querySelector('[data-testid="meeting-page-sign-in"] button') as HTMLButtonElement).click();
    (el.querySelector('[data-testid="meeting-page-create-account"] button') as HTMLButtonElement).click();

    expect(signIn).toHaveBeenCalledTimes(2);
    expect(view.signInUrl()).toBe('/login?returnTo=%2Fmeetings%2F123%3Fpassword%3Dsecret');
  });
});
