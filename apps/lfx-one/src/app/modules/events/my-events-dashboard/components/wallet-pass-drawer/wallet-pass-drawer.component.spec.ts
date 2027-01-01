// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA } from '@angular/cdk/dialog';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { MyPassResponse } from '@lfx-one/shared/interfaces';
import { EventsService } from '@services/events.service';
import { UserService } from '@services/user.service';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { WalletPassDrawerComponent } from './wallet-pass-drawer.component';

const PASS: MyPassResponse = {
  status: 'Accepted',
  confirmationNumber: 'CONF-12345',
  eventName: 'Test Summit 2027',
  startDate: '2027-03-01T09:00:00.000Z',
  endDate: '2027-03-03T17:00:00.000Z',
  venue: 'Test Hall, Test City',
  ticketName: 'General Admission',
  passUrls: { apple: '/api/events/test-summit/my-pass/apple?token=t', google: 'https://pay.google.com/gp/v/save/jwt' },
};

async function open(
  getMyPass: ReturnType<typeof vi.fn>,
  getGoogleSaveUrl: ReturnType<typeof vi.fn> = vi.fn()
): Promise<ComponentFixture<WalletPassDrawerComponent>> {
  await TestBed.configureTestingModule({
    imports: [WalletPassDrawerComponent],
    providers: [
      provideNoopAnimations(),
      { provide: UserService, useValue: { user: signal({ email: 'ada@example.com' }) } },
      { provide: EventsService, useValue: { getMyPass, getGoogleSaveUrl } },
      { provide: DIALOG_DATA, useValue: { slug: 'test-summit', eventId: 'lfpl7ZCH2OcerPMbRR', eventName: 'Test Summit 2027' } },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(WalletPassDrawerComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const q = (testId: string) => document.body.querySelector(`[data-testid="${testId}"]`);

describe('WalletPassDrawerComponent', () => {
  it('is a uikit drawer titled Your pass, with the event name as its subtitle', async () => {
    await open(vi.fn(() => of(PASS)));
    expect(q('wallet-pass-drawer')?.tagName.toLowerCase()).toBe('lfx-ui-drawer');
    expect(q('ui-drawer-title')?.textContent?.trim()).toBe('Your pass');
    expect(q('ui-drawer-subtitle')?.textContent?.trim()).toBe('Test Summit 2027');
  });

  it('shows a loading state until the pass arrives', async () => {
    await TestBed.configureTestingModule({
      imports: [WalletPassDrawerComponent],
      providers: [
        provideNoopAnimations(),
        { provide: UserService, useValue: { user: signal({ email: 'ada@example.com' }) } },
        { provide: EventsService, useValue: { getMyPass: () => new Subject<MyPassResponse>() } },
        { provide: DIALOG_DATA, useValue: { slug: 'test-summit', eventId: 'lfpl7ZCH2OcerPMbRR', eventName: 'Test Summit 2027' } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(WalletPassDrawerComponent);
    fixture.detectChanges();
    expect(q('wallet-pass-loading')).not.toBeNull();
  });

  it('reads the pass for the event slug when opened, and shows the QR with the confirmation number only', async () => {
    const getMyPass = vi.fn(() => of(PASS));
    await open(getMyPass);

    expect(getMyPass).toHaveBeenCalledOnce();
    expect(getMyPass).toHaveBeenCalledWith('test-summit', 'lfpl7ZCH2OcerPMbRR');
    expect(q('wallet-pass-confirmation')?.textContent?.trim()).toBe('CONF-12345');
    expect(document.body.querySelector('lfx-qr-code')).not.toBeNull();
  });

  it('leads with the confirmation header, above the QR', async () => {
    await open(vi.fn(() => of({ ...PASS, timezone: 'Europe/Paris' })));

    const header = q('registration-confirmation') as HTMLElement;
    expect(header.textContent).toContain("You're registered");
    expect(header.textContent).toContain('Monday, March 1, 2027 - Wednesday, March 3, 2027');
    expect(header.textContent).toContain('10:00 AM GMT+1');
    expect(header.textContent).toContain('General Admission');
    expect(header.textContent).toContain('Confirmation sent to ada@example.com');
    expect(header.compareDocumentPosition(document.body.querySelector('lfx-qr-code')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('offers Add to Apple Wallet and Add to Google Wallet when both URLs exist', async () => {
    await open(vi.fn(() => of(PASS)));

    expect(q('wallet-pass-privacy-note')?.textContent?.trim()).toBe('Adding to Apple or Google Wallet shares your name and ticket with them.');
    expect(q('wallet-pass-apple')).not.toBeNull();
    expect(q('wallet-pass-google')).not.toBeNull();
  });

  it('keeps the credential subtree out of RUM Session Replay and gives the wallet buttons fixed action names', async () => {
    await open(vi.fn(() => of(PASS)));

    const credential = q('wallet-pass-credential') as HTMLElement;
    expect(credential.getAttribute('data-dd-privacy')).toBe('hidden');
    // The QR, the confirmation number and both wallet buttons are all inside it.
    expect(credential.querySelector('lfx-qr-code')).not.toBeNull();
    expect(credential.contains(q('wallet-pass-confirmation'))).toBe(true);
    expect(credential.contains(q('wallet-pass-apple'))).toBe(true);
    expect(credential.contains(q('wallet-pass-google'))).toBe(true);
    // RUM names click actions from element text regardless of privacy, so the names are fixed.
    expect(q('wallet-pass-apple')?.getAttribute('data-dd-action-name')).toBe('Add to Apple Wallet');
    expect(q('wallet-pass-google')?.getAttribute('data-dd-action-name')).toBe('Add to Google Wallet');
  });

  it('shows the official badge artwork unmodified, and falls back to a text button if the Apple file is not deployed', async () => {
    const fixture = await open(vi.fn(() => of(PASS)));

    expect(q('wallet-pass-google-badge')?.getAttribute('src')).toBe('/images/wallet/add-to-google-wallet.svg');
    expect(q('wallet-pass-google-badge')?.getAttribute('alt')).toBe('Add to Google Wallet');
    const apple = q('wallet-pass-apple-badge') as HTMLImageElement;
    expect(apple.getAttribute('src')).toBe('/images/wallet/add-to-apple-wallet.svg');
    expect(apple.getAttribute('alt')).toBe('Add to Apple Wallet');

    apple.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(q('wallet-pass-apple-fallback')).not.toBeNull();
  });

  it('shows the venue row when the source returns one', async () => {
    await open(vi.fn(() => of(PASS)));
    expect(q('wallet-pass-venue')).not.toBeNull();
  });

  it('hides the venue row when the source returns none', async () => {
    await open(vi.fn(() => of({ ...PASS, venue: '' })));
    expect(q('wallet-pass-venue')).toBeNull();
  });

  it('asks for a fresh Apple URL on tap instead of using the one on screen, then downloads it', async () => {
    const fresh = { ...PASS, passUrls: { ...PASS.passUrls, apple: '/api/events/test-summit/my-pass/apple?token=fresh' } };
    const getMyPass = vi.fn().mockReturnValueOnce(of(PASS)).mockReturnValueOnce(of(fresh));
    const fixture = await open(getMyPass);
    const navigate = vi.spyOn(fixture.componentInstance as unknown as { navigate: (url: string) => void }, 'navigate').mockImplementation(() => undefined);

    (q('wallet-pass-apple') as HTMLButtonElement).click();

    expect(getMyPass).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledWith('/api/events/test-summit/my-pass/apple?token=fresh');
  });

  describe('Add to Google Wallet', () => {
    const SAVE = 'https://pay.google.com/gp/v/save/jwt';
    const FRESH_GOOGLE = '/api/events/test-summit/my-pass/google?token=fresh';
    const fresh = { ...PASS, passUrls: { ...PASS.passUrls, google: FRESH_GOOGLE } };
    const spyNavigate = (fixture: ComponentFixture<WalletPassDrawerComponent>) =>
      vi.spyOn(fixture.componentInstance as unknown as { navigate: (url: string) => void }, 'navigate').mockImplementation(() => undefined);

    it('asks for a fresh URL on tap, resolves the save link through the API, and navigates to it only on success', async () => {
      const getMyPass = vi.fn().mockReturnValueOnce(of(PASS)).mockReturnValueOnce(of(fresh));
      const getGoogleSaveUrl = vi.fn(() => of({ url: SAVE }));
      const fixture = await open(getMyPass, getGoogleSaveUrl);
      const navigate = spyNavigate(fixture);

      (q('wallet-pass-google') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(getMyPass).toHaveBeenCalledTimes(2);
      expect(getGoogleSaveUrl).toHaveBeenCalledWith(FRESH_GOOGLE);
      expect(navigate).toHaveBeenCalledWith(SAVE);
      expect(q('wallet-pass-google-unavailable')).toBeNull();
    });

    it('keeps the drawer open with the QR and a short message, and navigates nowhere, when Google fails (503)', async () => {
      const getMyPass = vi.fn().mockReturnValueOnce(of(PASS)).mockReturnValueOnce(of(fresh));
      const getGoogleSaveUrl = vi.fn(() => throwError(() => ({ status: 503 })));
      const fixture = await open(getMyPass, getGoogleSaveUrl);
      const navigate = spyNavigate(fixture);

      (q('wallet-pass-google') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(navigate).not.toHaveBeenCalled();
      expect(q('wallet-pass-google-unavailable')?.textContent?.trim()).toBe('Google Wallet is unavailable, use the QR.');
      expect(q('wallet-pass-confirmation')?.textContent?.trim()).toBe('CONF-12345');
      expect(document.body.querySelector('lfx-qr-code')).not.toBeNull();
      expect(q('wallet-pass-unavailable')).toBeNull();
      expect((q('wallet-pass-google') as HTMLButtonElement).disabled).toBe(false);
    });

    it('treats a fresh pass without a Google URL as unavailable', async () => {
      const noGoogle = { ...PASS, passUrls: { ...PASS.passUrls, google: null } };
      const fixture = await open(vi.fn().mockReturnValueOnce(of(PASS)).mockReturnValueOnce(of(noGoogle)), vi.fn());
      const navigate = spyNavigate(fixture);

      (q('wallet-pass-google') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(navigate).not.toHaveBeenCalled();
      expect(q('wallet-pass-google-unavailable')).not.toBeNull();
    });

    it('does not navigate to a link that is not a Google save link', async () => {
      const fixture = await open(
        vi.fn().mockReturnValueOnce(of(PASS)).mockReturnValueOnce(of(fresh)),
        vi.fn(() => of({ url: 'https://evil.example/save' }))
      );
      const navigate = spyNavigate(fixture);

      (q('wallet-pass-google') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(navigate).not.toHaveBeenCalled();
      expect(q('wallet-pass-google-unavailable')).not.toBeNull();
    });

    it('does not navigate when the drawer is destroyed before the save link arrives', async () => {
      const link = new Subject<{ url: string }>();
      const fixture = await open(
        vi.fn().mockReturnValueOnce(of(PASS)).mockReturnValueOnce(of(fresh)),
        vi.fn(() => link)
      );
      const navigate = spyNavigate(fixture);

      (q('wallet-pass-google') as HTMLButtonElement).click();
      fixture.destroy();
      link.next({ url: SAVE });
      link.complete();

      expect(navigate).not.toHaveBeenCalled();
    });
  });

  it('shows the unavailable message when the fresh Apple URL cannot be read', async () => {
    const getMyPass = vi
      .fn()
      .mockReturnValueOnce(of(PASS))
      .mockReturnValueOnce(throwError(() => new Error('404')));
    const fixture = await open(getMyPass);

    (q('wallet-pass-apple') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(q('wallet-pass-unavailable')).not.toBeNull();
  });

  it('hides a platform button whose URL is null and keeps the in-app QR', async () => {
    await open(vi.fn(() => of({ ...PASS, passUrls: { apple: null, google: null } })));
    expect(q('wallet-pass-privacy-note')).toBeNull();

    expect(q('wallet-pass-apple')).toBeNull();
    expect(q('wallet-pass-google')).toBeNull();
    expect(q('wallet-pass-confirmation')).not.toBeNull();
  });

  it('renders no Apple button at all (no badge, no text fallback, nothing disabled) when only the Apple URL is null', async () => {
    await open(vi.fn(() => of({ ...PASS, passUrls: { apple: null, google: 'https://pay.google.com/gp/v/save/x' } })));

    expect(q('wallet-pass-apple')).toBeNull();
    expect(q('wallet-pass-apple-badge')).toBeNull();
    expect(q('wallet-pass-apple-fallback')).toBeNull();
    expect(document.body.textContent).not.toContain('Add to Apple Wallet');
    expect(q('wallet-pass-google')).not.toBeNull();
  });

  it('shows the unavailable message when the read fails (e.g. 404)', async () => {
    await open(vi.fn(() => throwError(() => new Error('404'))));

    expect(q('wallet-pass-unavailable')).not.toBeNull();
    expect(q('wallet-pass-confirmation')).toBeNull();
  });
});
