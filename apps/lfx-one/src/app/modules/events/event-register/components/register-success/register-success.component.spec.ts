// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { EventsService } from '@app/shared/services/events.service';
import { UiDrawerService } from '@app/shared/uikit/drawer/drawer.service';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { RegisterSuccessComponent } from './register-success.component';

const NUMBER = 'MOCKCONF42';
const pass = (google: string | null) => ({ passUrls: { apple: null, google } });

async function render(getMyPass: ReturnType<typeof vi.fn>) {
  const open = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: EventsService, useValue: { getMyPass } },
      { provide: UiDrawerService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(RegisterSuccessComponent);
  fixture.componentRef.setInput('slug', 'summit');
  fixture.componentRef.setInput('eventName', 'Test Summit 2027');
  fixture.componentRef.setInput('confirmationNumber', NUMBER);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const part = (id: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="event-register-${id}"]`);
  return { fixture, open, part };
}

describe('RegisterSuccessComponent', () => {
  it('masks the confirmation number until asked for it', async () => {
    const { fixture, part } = await render(vi.fn().mockReturnValue(of(pass(null))));

    expect(part('confirmation')?.textContent?.trim()).toBe('•••••••F42');
    part('reveal-number')!.click();
    fixture.detectChanges();
    expect(part('confirmation')?.textContent?.trim()).toBe(NUMBER);
    expect(part('success-email')?.textContent?.trim()).toBe('We email your confirmation to you.');
    expect(part('wallet')).toBeNull();
  });

  it('offers the wallet button only with a pass, and opens the drawer', async () => {
    const { open, part } = await render(vi.fn().mockReturnValue(of(pass('/api/events/summit/my-pass/google'))));

    part('wallet')!.querySelector('button')!.click();
    expect(open).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ data: { slug: 'summit', eventId: '', eventName: 'Test Summit 2027' } }));
  });

  it('asks by event id when the slug is unknown, and shows no button when neither has a pass', async () => {
    const notFound = throwError(() => new HttpErrorResponse({ status: 404 }));
    const getMyPass = vi.fn().mockReturnValue(notFound);
    const { part } = await render(getMyPass);

    expect(getMyPass).toHaveBeenCalledWith(null, 'summit');
    expect(part('wallet')).toBeNull();
  });
});
