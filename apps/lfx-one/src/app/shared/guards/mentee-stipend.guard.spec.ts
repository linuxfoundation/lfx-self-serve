// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree } from '@angular/router';
import { MentorshipMenteeApplication } from '@lfx-one/shared/interfaces';
import { MentorshipMenteeService } from '@services/mentorship-mentee.service';
import { menteeTestApplication } from '@shared/testing/mentorship-mentee-test-data';
import { firstValueFrom, isObservable, Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { menteeStipendGuard } from './mentee-stipend.guard';

describe('menteeStipendGuard', () => {
  const overview = { toString: () => '/mentorship/mentee/overview' } as unknown as UrlTree;

  const run = async (applications: Observable<{ data: MentorshipMenteeApplication[]; total: number }>, platform = 'browser') => {
    const getMenteeApplications = vi.fn().mockReturnValue(applications);
    const createUrlTree = vi.fn().mockReturnValue(overview);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: PLATFORM_ID, useValue: platform },
        { provide: MentorshipMenteeService, useValue: { getMenteeApplications } },
        { provide: Router, useValue: { createUrlTree } },
      ],
    });
    const result = TestBed.runInInjectionContext(() => menteeStipendGuard({} as never, {} as never));
    return { result: isObservable(result) ? await firstValueFrom(result) : result, getMenteeApplications, createUrlTree };
  };

  const list = (...data: MentorshipMenteeApplication[]) => of({ data, total: data.length });

  it('allows an accepted or a graduated mentee of a paid program', async () => {
    expect((await run(list(menteeTestApplication({ upstreamStatus: 'accepted', programIsPaid: true })))).result).toBe(true);
    expect((await run(list(menteeTestApplication({ upstreamStatus: 'graduated', programIsPaid: true })))).result).toBe(true);
  });

  it('sends anyone else to Overview', async () => {
    const unpaid = await run(list(menteeTestApplication({ upstreamStatus: 'accepted', programIsPaid: false })));
    expect(unpaid.result).toBe(overview);
    expect(unpaid.createUrlTree).toHaveBeenCalledWith(['/mentorship/mentee/overview']);

    expect((await run(list(menteeTestApplication({ upstreamStatus: 'pending', programIsPaid: true })))).result).toBe(overview);
    expect((await run(list())).result).toBe(overview);
  });

  it('sends a graduated mentee whose term ended long ago to Overview', async () => {
    const term = { id: 'term-1', name: 'Spring 2020', endDate: '2020-05-31T23:59:59.999Z' };
    expect((await run(list(menteeTestApplication({ upstreamStatus: 'graduated', programIsPaid: true, term })))).result).toBe(overview);
  });

  it('sends the mentee to Overview when the applications read fails', async () => {
    expect((await run(throwError(() => new HttpErrorResponse({ status: 503 })))).result).toBe(overview);
  });

  it('allows the server render without reading the applications', async () => {
    const { result, getMenteeApplications } = await run(list(), 'server');
    expect(result).toBe(true);
    expect(getMenteeApplications).not.toHaveBeenCalled();
  });
});
