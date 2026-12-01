// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { WriterSummary } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectService } from './project.service';
import { UserService } from './user.service';
import { WriterGrantsService } from './writer-grants.service';

/**
 * Covers the auth gate added for LFXV2-3266: on an anonymous/public route (e.g. a `/meetings/:id`
 * invite page) there's no session, so `getWriterSummary` would just 401. Both signals default
 * `false`, which is already the correct answer for that visitor, so the gate must skip the call
 * entirely rather than let it fire and fail closed. Since #6419 the server returns the complete
 * answer, so the unscoped `getProjects` sweep must never run, signed in or not.
 */
describe('WriterGrantsService', () => {
  let getWriterSummary: ReturnType<typeof vi.fn>;
  let getProjects: ReturnType<typeof vi.fn>;
  let userService: UserService;

  beforeEach(() => {
    getWriterSummary = vi.fn().mockReturnValue(of({ hasWriterFoundation: false, hasWriterProject: false } as WriterSummary));
    getProjects = vi.fn().mockReturnValue(of([]));

    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectService, useValue: { getWriterSummary, getProjects } },
        { provide: HttpClient, useValue: { get: vi.fn().mockReturnValue(of({})), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    });

    userService = TestBed.inject(UserService);
  });

  it('skips the lookup and leaves both signals false when unauthenticated', () => {
    userService.authenticated.set(false);
    const service = TestBed.inject(WriterGrantsService);

    TestBed.inject(ApplicationRef).tick();

    expect(getWriterSummary).not.toHaveBeenCalled();
    expect(getProjects).not.toHaveBeenCalled();
    expect(service.hasWriterFoundation()).toBe(false);
    expect(service.hasWriterProject()).toBe(false);
  });

  it('calls getWriterSummary and widens the signals when authenticated', () => {
    userService.authenticated.set(true);
    getWriterSummary.mockReturnValue(of({ hasWriterFoundation: true, hasWriterProject: false } as WriterSummary));
    const service = TestBed.inject(WriterGrantsService);

    TestBed.inject(ApplicationRef).tick();

    expect(getWriterSummary).toHaveBeenCalledTimes(1);
    expect(service.hasWriterFoundation()).toBe(true);
    expect(service.hasWriterProject()).toBe(false);
  });

  it('never sweeps every visible project once the lookup settles (#6419)', () => {
    vi.useFakeTimers();
    try {
      userService.authenticated.set(true);
      TestBed.inject(WriterGrantsService);

      TestBed.inject(ApplicationRef).tick();
      vi.runAllTimers();

      expect(getWriterSummary).toHaveBeenCalledTimes(1);
      expect(getProjects).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  describe('summaryResolved', () => {
    it('is resolved at once when there is no session', () => {
      userService.authenticated.set(false);
      const service = TestBed.inject(WriterGrantsService);

      TestBed.inject(ApplicationRef).tick();

      expect(service.summaryResolved()).toBe(true);
    });

    it('resolves only once the lookup settles', () => {
      const summary = new Subject<WriterSummary>();
      getWriterSummary.mockReturnValue(summary);
      userService.authenticated.set(true);
      const service = TestBed.inject(WriterGrantsService);

      TestBed.inject(ApplicationRef).tick();
      expect(service.summaryResolved()).toBe(false);

      summary.next({ hasWriterFoundation: false, hasWriterProject: false } as WriterSummary);
      summary.complete();
      expect(service.summaryResolved()).toBe(true);
    });
  });

  describe('lookupFailed', () => {
    it('flags a failed fast path apart from "no grants", and retrySummary clears it with the answer', () => {
      getWriterSummary.mockReturnValue(of(null));
      userService.authenticated.set(true);
      const service = TestBed.inject(WriterGrantsService);

      TestBed.inject(ApplicationRef).tick();
      expect(service.summaryResolved()).toBe(true);
      expect(service.lookupFailed()).toBe(true);

      getWriterSummary.mockReturnValue(of({ hasWriterFoundation: true, hasWriterProject: false } as WriterSummary));
      service.retrySummary().subscribe();

      expect(service.lookupFailed()).toBe(false);
      expect(service.hasWriterFoundation()).toBe(true);
    });

    it('keeps the confirmed grants of an incomplete answer but still flags it for a retry (#6419)', () => {
      getWriterSummary.mockReturnValue(of({ hasWriterFoundation: true, hasWriterProject: false, incomplete: true } as WriterSummary));
      userService.authenticated.set(true);
      const service = TestBed.inject(WriterGrantsService);

      TestBed.inject(ApplicationRef).tick();
      expect(service.summaryResolved()).toBe(true);
      expect(service.hasWriterFoundation()).toBe(true);
      expect(service.lookupFailed()).toBe(true);

      getWriterSummary.mockReturnValue(of({ hasWriterFoundation: true, hasWriterProject: true } as WriterSummary));
      service.retrySummary().subscribe();

      expect(service.lookupFailed()).toBe(false);
      expect(service.hasWriterProject()).toBe(true);
    });

    it('shares one in-flight retry between concurrent callers', () => {
      userService.authenticated.set(true);
      const service = TestBed.inject(WriterGrantsService);
      const pending = new Subject<WriterSummary | null>();
      getWriterSummary.mockReturnValue(pending);
      getWriterSummary.mockClear();

      service.retrySummary().subscribe();
      service.retrySummary().subscribe();
      expect(getWriterSummary).toHaveBeenCalledTimes(1);

      pending.next({ hasWriterFoundation: false, hasWriterProject: false } as WriterSummary);
      pending.complete();
      getWriterSummary.mockReturnValue(of(null));
      service.retrySummary().subscribe();
      expect(getWriterSummary).toHaveBeenCalledTimes(2);
    });
  });
});
