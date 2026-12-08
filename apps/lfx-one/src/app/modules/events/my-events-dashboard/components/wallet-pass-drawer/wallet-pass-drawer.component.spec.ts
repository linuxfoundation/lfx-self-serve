// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { MyPassResponse } from '@lfx-one/shared/interfaces';
import { EventsService } from '@services/events.service';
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

async function open(getMyPass: ReturnType<typeof vi.fn>): Promise<ComponentFixture<WalletPassDrawerComponent>> {
  await TestBed.configureTestingModule({
    imports: [WalletPassDrawerComponent],
    providers: [provideNoopAnimations(), { provide: EventsService, useValue: { getMyPass } }],
  }).compileComponents();

  const fixture = TestBed.createComponent(WalletPassDrawerComponent);
  fixture.detectChanges();
  fixture.componentRef.setInput('slug', 'test-summit');
  fixture.componentRef.setInput('eventName', 'Test Summit 2027');
  fixture.componentRef.setInput('visible', true);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const q = (testId: string) => document.body.querySelector(`[data-testid="${testId}"]`);

describe('WalletPassDrawerComponent', () => {
  it('reads the pass for the event slug when opened, and shows the QR with the confirmation number only', async () => {
    const getMyPass = vi.fn(() => of(PASS));
    await open(getMyPass);

    expect(getMyPass).toHaveBeenCalledOnce();
    expect(getMyPass).toHaveBeenCalledWith('test-summit');
    expect(q('wallet-pass-confirmation')?.textContent?.trim()).toBe('CONF-12345');
    expect(document.body.querySelector('lfx-qr-code')).not.toBeNull();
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

  it('asks for a fresh Google URL on tap, then follows it (the server creates the pass at Google then)', async () => {
    const fresh = { ...PASS, passUrls: { ...PASS.passUrls, google: '/api/events/test-summit/my-pass/google?token=fresh' } };
    const getMyPass = vi.fn().mockReturnValueOnce(of(PASS)).mockReturnValueOnce(of(fresh));
    const fixture = await open(getMyPass);
    const navigate = vi.spyOn(fixture.componentInstance as unknown as { navigate: (url: string) => void }, 'navigate').mockImplementation(() => undefined);

    (q('wallet-pass-google') as HTMLButtonElement).click();

    expect(getMyPass).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledWith('/api/events/test-summit/my-pass/google?token=fresh');
  });

  it('does not redirect when the drawer is destroyed before the fresh URL arrives', async () => {
    const fresh = new Subject<MyPassResponse>();
    const getMyPass = vi.fn().mockReturnValueOnce(of(PASS)).mockReturnValueOnce(fresh);
    const fixture = await open(getMyPass);
    const navigate = vi.spyOn(fixture.componentInstance as unknown as { navigate: (url: string) => void }, 'navigate').mockImplementation(() => undefined);

    (q('wallet-pass-google') as HTMLButtonElement).click();
    fixture.destroy();
    fresh.next({ ...PASS, passUrls: { ...PASS.passUrls, google: '/api/events/test-summit/my-pass/google?token=late' } });
    fresh.complete();

    expect(navigate).not.toHaveBeenCalled();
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

  it('keeps showing the pass while the drawer closes, with no unavailable flash', async () => {
    const fixture = await open(vi.fn(() => of(PASS)));

    fixture.componentRef.setInput('visible', false);
    fixture.detectChanges();

    expect(q('wallet-pass-unavailable')).toBeNull();
  });

  it('hides a platform button whose URL is null and keeps the in-app QR', async () => {
    await open(vi.fn(() => of({ ...PASS, passUrls: { apple: null, google: null } })));
    expect(q('wallet-pass-privacy-note')).toBeNull();

    expect(q('wallet-pass-apple')).toBeNull();
    expect(q('wallet-pass-google')).toBeNull();
    expect(q('wallet-pass-confirmation')).not.toBeNull();
  });

  it('shows the unavailable message when the read fails (e.g. 404)', async () => {
    await open(vi.fn(() => throwError(() => new Error('404'))));

    expect(q('wallet-pass-unavailable')).not.toBeNull();
    expect(q('wallet-pass-confirmation')).toBeNull();
  });

  it('does not read anything while closed', async () => {
    const getMyPass = vi.fn(() => of(PASS));
    await TestBed.configureTestingModule({
      imports: [WalletPassDrawerComponent],
      providers: [provideNoopAnimations(), { provide: EventsService, useValue: { getMyPass } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(WalletPassDrawerComponent);
    fixture.componentRef.setInput('slug', 'test-summit');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(getMyPass).not.toHaveBeenCalled();
  });
});
