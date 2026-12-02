// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { UserService } from '@app/shared/services/user.service';
import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';

import { EventRegisterComponent } from './event-register.component';

const SETUP = {
  eventName: 'TEST ONE PAGE FORM 2027',
  ticketName: 'Attendee',
  questions: [{ id: 'q1', text: 'Why are you attending?', type: 'Text', choices: [], required: true, profileField: null, sensitive: false }],
};

function create(query: Record<string, string> = {}) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: convertToParamMap({ slug: 'test-one-page-form-2027' }), queryParamMap: convertToParamMap(query) } },
      },
      { provide: UserService, useValue: { user: signal({ email: 'person@example.com', given_name: 'Pat', family_name: 'Doe' }) } },
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(EventRegisterComponent);
  fixture.detectChanges();
  return { fixture, http };
}

describe('EventRegisterComponent', () => {
  for (const width of [390, 430]) {
    it(`renders the ticket, prefilled details and questions at ${width}px`, async () => {
      const { fixture, http } = create();
      (fixture.nativeElement as HTMLElement).style.width = `${width}px`;
      http.expectOne('/api/events/test-one-page-form-2027/register/setup').flush(SETUP);
      await fixture.whenStable();
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('[data-testid="event-register-ticket"]')?.textContent).toContain('Attendee');
      expect((el.querySelector('input[name="email"]') as HTMLInputElement).value).toBe('person@example.com');
      expect((el.querySelector('input[name="email"]') as HTMLInputElement).readOnly).toBe(true);
      expect((el.querySelector('input[name="firstName"]') as HTMLInputElement).value).toBe('Pat');
      expect(el.textContent).toContain('Why are you attending?');
      // Single column that never exceeds the viewport: a full-width, max-width-bounded section.
      expect(el.querySelector('section')?.className).toContain('w-full');
      expect(el.querySelector('section')?.className).toContain('max-w-xl');
    });
  }

  it('submits answers with utm and click ids only, then shows the confirmation number and QR', async () => {
    const { fixture, http } = create({ utm_source: 'x', gclid: 'g1', email: 'ignored@example.com' });
    http.expectOne('/api/events/test-one-page-form-2027/register/setup').flush(SETUP);
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const answer = el.querySelector('form input:not([name])') as HTMLInputElement;
    answer.value = 'because';
    answer.dispatchEvent(new Event('input'));
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));

    const post = http.expectOne('/api/events/test-one-page-form-2027/register');
    expect(post.request.body.tracking).toEqual({ utm_source: 'x', gclid: 'g1' });
    expect(post.request.body.answers).toEqual([{ questionId: 'q1', text: 'because' }]);
    post.flush({ confirmationNumber: 'KHN2S7QW25D', attendeeId: 'a1' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="event-register-confirmation-number"]')?.textContent).toBe('KHN2S7QW25D');
    expect(el.querySelector('lfx-qr-code')).not.toBeNull();
  });

  it('shows the server message when registration is unavailable', async () => {
    const { fixture, http } = create();
    http
      .expectOne('/api/events/test-one-page-form-2027/register/setup')
      .flush({ error: 'Registration for this event is not available here.', code: 'NOT_NATIVE', path: '/x' }, { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="event-register-unavailable"]')?.textContent).toContain('not available here');
  });
});
