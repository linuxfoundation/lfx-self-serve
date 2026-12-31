// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { environment } from '@environments/environment';
import {
  MENTORSHIP_EXPENSIFY_URL,
  MENTORSHIP_MENTEE_STIPEND_CONTACT,
  MENTORSHIP_MENTEE_STIPEND_INTRO,
  MENTORSHIP_MENTEE_STIPEND_STEPS,
  MENTORSHIP_MENTEE_STIPEND_TITLE,
} from '@lfx-one/shared/constants';
import { MentorshipMenteeApplication } from '@lfx-one/shared/interfaces';
import { buildMentorshipProgramsUrl } from '@lfx-one/shared/utils';
import { MentorshipMenteeService } from '@services/mentorship-mentee.service';
import { menteeServiceTestDouble, menteeTestApplication } from '@shared/testing/mentorship-mentee-test-data';
import { throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MenteeStipendComponent } from './mentee-stipend.component';

describe('MenteeStipendComponent', () => {
  let fixture: ComponentFixture<MenteeStipendComponent>;
  let navigate: ReturnType<typeof vi.fn>;

  const render = async (applications: MentorshipMenteeApplication[], fail = false, platform = 'browser'): Promise<void> => {
    navigate = vi.fn().mockResolvedValue(true);
    const menteeService = menteeServiceTestDouble(applications);
    if (fail) menteeService.getMenteeApplications.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [MenteeStipendComponent],
      providers: [
        { provide: MentorshipMenteeService, useValue: menteeService },
        { provide: Router, useValue: { navigate } },
        { provide: PLATFORM_ID, useValue: platform },
      ],
    });
    fixture = TestBed.createComponent(MenteeStipendComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const byTestId = (id: string): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`);

  const paid = menteeTestApplication({
    programId: '3f2b8c1e-7a44-4d0e-9b55-0c1d2e3f4a5b',
    programName: 'Example Paid Program',
    term: { id: 'term-1', name: 'Spring 2027' },
    upstreamStatus: 'accepted',
    programIsPaid: true,
  });

  it("shows the mentee's paid program, linked to its public page, with its term and the application status", async () => {
    await render([paid]);

    expect(byTestId('mentee-stipend-program')?.textContent?.trim()).toBe('Example Paid Program');
    expect(byTestId('mentee-stipend-program-link')?.getAttribute('href')).toBe(buildMentorshipProgramsUrl(environment.urls.mentorship, paid.programId));
    expect(byTestId('mentee-stipend-term')?.textContent?.trim()).toBe('Spring 2027');
    expect(byTestId('mentee-stipend-status')?.textContent?.trim()).toBe('Active');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows the program name as plain text without a UUID program id', async () => {
    await render([{ ...paid, programId: 'prog-1' }]);

    expect(byTestId('mentee-stipend-program')?.textContent?.trim()).toBe('Example Paid Program');
    expect(byTestId('mentee-stipend-program-link')).toBeNull();
  });

  it('explains the process in three steps and sends questions to the Program Admin, with no amount or date', async () => {
    await render([paid]);
    const text = byTestId('mentee-stipend')?.textContent ?? '';
    const element = fixture.nativeElement as HTMLElement;
    const steps = Array.from(element.querySelectorAll('[data-testid="mentee-stipend-step"]'));

    expect(byTestId('mentee-stipend-summary')?.textContent).toContain(MENTORSHIP_MENTEE_STIPEND_TITLE);
    expect(byTestId('mentee-stipend-intro')?.textContent?.trim()).toBe(MENTORSHIP_MENTEE_STIPEND_INTRO);
    expect(steps).toHaveLength(MENTORSHIP_MENTEE_STIPEND_STEPS.length);
    MENTORSHIP_MENTEE_STIPEND_STEPS.forEach((step, i) => expect(steps[i].textContent).toContain(step.title));
    expect(steps[1].textContent?.replace(/\s+/g, ' ')).toContain('Get Paid has the steps.');
    expect(byTestId('mentee-stipend-contact')?.textContent?.trim()).toBe(MENTORSHIP_MENTEE_STIPEND_CONTACT);
    expect(text).not.toMatch(/\$|USD|\d{4}-\d{2}-\d{2}/);
  });

  it('opens Expensify, the program and both stipend guides in a new tab', async () => {
    await render([paid]);
    const links: [string, string][] = [
      ['mentee-stipend-expensify', MENTORSHIP_EXPENSIFY_URL],
      ['mentee-stipend-step-get-paid', `${environment.urls.mentorship}/docs/stipends/get-paid`],
      ['mentee-stipend-get-paid', `${environment.urls.mentorship}/docs/stipends/get-paid`],
      ['mentee-stipend-amounts', `${environment.urls.mentorship}/docs/stipends/stipend-amounts`],
    ];

    expect(byTestId('mentee-stipend-program-link')?.getAttribute('target')).toBe('_blank');
    for (const [testId, href] of links) {
      const link = byTestId(testId) as HTMLAnchorElement;
      expect(link.getAttribute('href')).toBe(href);
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }
  });

  it('sends the mentee to Overview when no paid accepted or graduated application is left', async () => {
    await render([menteeTestApplication({ upstreamStatus: 'accepted', programIsPaid: false })]);

    expect(byTestId('mentee-stipend')).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/mentorship/mentee/overview'], { replaceUrl: true });
  });

  it('leaves the redirect to the browser during the server render', async () => {
    await render([], false, 'server');

    expect(byTestId('mentee-stipend')).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sends the mentee to Overview, where the error shows, when the read fails', async () => {
    await render([], true);

    expect(byTestId('mentee-stipend')).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/mentorship/mentee/overview'], { replaceUrl: true });
  });
});
