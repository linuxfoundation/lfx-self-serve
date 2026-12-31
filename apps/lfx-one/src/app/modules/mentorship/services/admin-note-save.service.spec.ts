// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  MENTORSHIP_ADMIN_NOTE_CLEAR_SUCCESS_SUMMARY,
  MENTORSHIP_ADMIN_NOTE_SAVE_ERROR_FALLBACK,
  MENTORSHIP_ADMIN_NOTE_SAVE_ERROR_MESSAGES,
  MENTORSHIP_ADMIN_NOTE_SAVE_ERROR_SUMMARY,
  MENTORSHIP_ADMIN_NOTE_SAVE_SUCCESS_SUMMARY,
  MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE,
} from '@lfx-one/shared/constants';
import { MentorshipSavedNote } from '@lfx-one/shared/interfaces';
import { MentorshipAdminService } from '@services/mentorship-admin.service';
import { MentorshipMentorService } from '@services/mentorship-mentor.service';
import { MessageService } from 'primeng/api';
import { firstValueFrom, Observable, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminNoteSaveService } from './admin-note-save.service';
import { MentorNoteSaveService } from './mentor-note-save.service';

describe('AdminNoteSaveService', () => {
  const APPLICATION_ID = '5d1c8e2f-3a4b-4c6d-8e9f-0a1b2c3d4e5f';

  let service: AdminNoteSaveService;
  let add: ReturnType<typeof vi.fn>;
  let updateApplicationNote: ReturnType<typeof vi.fn<(applicationId: string, note: string) => Observable<void>>>;

  const httpError = (status: number, error: unknown = null) => new HttpErrorResponse({ status, error });

  beforeEach(() => {
    add = vi.fn();
    updateApplicationNote = vi.fn(() => of(undefined));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: MessageService, useValue: { add } },
        { provide: MentorshipAdminService, useValue: { updateApplicationNote } },
        { provide: MentorshipMentorService, useValue: { updateApplicationNote } },
      ],
    });

    service = TestBed.inject(AdminNoteSaveService);
  });

  it('saves the note, toasts success and emits true', async () => {
    await expect(firstValueFrom(service.save(APPLICATION_ID, 'Strong screening call.'))).resolves.toBe(true);

    expect(updateApplicationNote).toHaveBeenCalledWith(APPLICATION_ID, 'Strong screening call.');
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: MENTORSHIP_ADMIN_NOTE_SAVE_SUCCESS_SUMMARY }));
  });

  it('toasts a cleared note as cleared', async () => {
    await expect(firstValueFrom(service.save(APPLICATION_ID, ''))).resolves.toBe(true);

    expect(updateApplicationNote).toHaveBeenCalledWith(APPLICATION_ID, '');
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: MENTORSHIP_ADMIN_NOTE_CLEAR_SUCCESS_SUMMARY }));
  });

  it.each([403, 404])('shows the %i copy and emits false', async (status) => {
    updateApplicationNote.mockReturnValueOnce(throwError(() => httpError(status, { error: 'upstream text' })));

    await expect(firstValueFrom(service.save(APPLICATION_ID, 'Note'))).resolves.toBe(false);

    expect(add).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: MENTORSHIP_ADMIN_NOTE_SAVE_ERROR_SUMMARY,
        detail: MENTORSHIP_ADMIN_NOTE_SAVE_ERROR_MESSAGES[status],
      })
    );
  });

  it("shows the server's message for the impersonation guard's 403", async () => {
    updateApplicationNote.mockReturnValueOnce(
      throwError(() => httpError(403, { error: 'Read-only while impersonating.', code: MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE }))
    );

    await expect(firstValueFrom(service.save(APPLICATION_ID, 'Note'))).resolves.toBe(false);

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: 'Read-only while impersonating.' }));
  });

  it('reports the note as saving until the save settles, then announces it', () => {
    const pending = new Subject<void>();
    updateApplicationNote.mockReturnValueOnce(pending);
    const saved: MentorshipSavedNote[] = [];
    service.saved$.subscribe((note) => saved.push(note));

    service.save(APPLICATION_ID, 'Strong screening call.').subscribe();

    expect(service.isSaving(APPLICATION_ID)).toBe(true);
    expect(saved).toEqual([]);

    pending.next();
    pending.complete();

    expect(service.isSaving(APPLICATION_ID)).toBe(false);
    expect(saved).toEqual([{ applicationId: APPLICATION_ID, note: 'Strong screening call.' }]);
  });

  it('shares a save with the mentor side, since the application has one note', () => {
    const pending = new Subject<void>();
    updateApplicationNote.mockReturnValueOnce(pending);
    const mentorSave = TestBed.inject(MentorNoteSaveService);
    const readStarted = service.currentVersion();
    const saved: MentorshipSavedNote[] = [];
    service.saved$.subscribe((note) => saved.push(note));

    mentorSave.save(APPLICATION_ID, 'Saved as a mentor.').subscribe();
    expect(service.isSaving(APPLICATION_ID)).toBe(true);

    pending.next();
    pending.complete();
    expect(service.isSaving(APPLICATION_ID)).toBe(false);
    expect(saved).toEqual([{ applicationId: APPLICATION_ID, note: 'Saved as a mentor.' }]);
    expect(service.notesSavedSince(readStarted)).toEqual(new Map([[APPLICATION_ID, 'Saved as a mentor.']]));
  });

  it('stops reporting a failed save as saving and announces nothing', async () => {
    updateApplicationNote.mockReturnValueOnce(throwError(() => httpError(500)));
    const saved: MentorshipSavedNote[] = [];
    service.saved$.subscribe((note) => saved.push(note));

    await firstValueFrom(service.save(APPLICATION_ID, 'Note'));

    expect(service.isSaving(APPLICATION_ID)).toBe(false);
    expect(saved).toEqual([]);
  });

  it('hands a read the notes saved since it started, the last save of each winning', async () => {
    const OTHER_ID = '6e2d9f3a-4b5c-4d7e-9f0a-1b2c3d4e5f6a';
    await firstValueFrom(service.save(OTHER_ID, 'before the read'));
    const readStarted = service.currentVersion();

    await firstValueFrom(service.save(APPLICATION_ID, 'first'));
    await firstValueFrom(service.save(APPLICATION_ID, ''));

    expect(service.notesSavedSince(readStarted)).toEqual(new Map([[APPLICATION_ID, '']]));
    expect(service.notesSavedSince(service.currentVersion()).size).toBe(0);
  });

  it('unlocks only the application a single-application read was for', () => {
    const OTHER_ID = '6e2d9f3a-4b5c-4d7e-9f0a-1b2c3d4e5f6a';
    for (const id of [APPLICATION_ID, OTHER_ID]) {
      service.lock(id);
      service.markLanded(id);
    }
    const readStarted = service.currentLandedSequence();

    service.releaseReadSince(readStarted, APPLICATION_ID);
    expect(service.isLocked(APPLICATION_ID)).toBe(false);
    expect(service.isLocked(OTHER_ID)).toBe(true);

    service.releaseReadSince(readStarted);
    expect(service.isLocked(OTHER_ID)).toBe(false);
  });

  it('hands a read no note from a failed save', async () => {
    const readStarted = service.currentVersion();
    updateApplicationNote.mockReturnValueOnce(throwError(() => httpError(500)));

    await firstValueFrom(service.save(APPLICATION_ID, 'Note'));

    expect(service.notesSavedSince(readStarted).size).toBe(0);
  });

  it('shows the fallback for any other failure', async () => {
    updateApplicationNote.mockReturnValueOnce(throwError(() => httpError(503)));

    await expect(firstValueFrom(service.save(APPLICATION_ID, 'Note'))).resolves.toBe(false);

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: MENTORSHIP_ADMIN_NOTE_SAVE_ERROR_FALLBACK }));
  });
});
