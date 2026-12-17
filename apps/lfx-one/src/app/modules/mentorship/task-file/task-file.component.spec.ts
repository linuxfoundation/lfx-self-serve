// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, of, Subject, throwError } from 'rxjs';
import { MentorshipTaskFileOpened } from '@lfx-one/shared/interfaces';
import { describe, expect, it, vi } from 'vitest';

import { MentorshipTaskFileService } from '../services/mentorship-task-file.service';
import { TaskFileComponent } from './task-file.component';

describe('TaskFileComponent', () => {
  const taskId = '4d3c2b1a-0000-4000-8000-0000000000ab';

  let fixture: ComponentFixture<TaskFileComponent>;
  let openFile: ReturnType<typeof vi.fn>;
  let download: ReturnType<typeof vi.fn>;
  const saved: MentorshipTaskFileOpened = { fileName: 'resume.docx', shown: false };
  const shown: MentorshipTaskFileOpened = { fileName: 'resume.pdf', shown: true };

  const build = (options: { id?: string; open?: () => Observable<MentorshipTaskFileOpened | null>; platform?: string } = {}): void => {
    const { id = taskId, open = () => of(saved), platform = 'browser' } = options;
    openFile = vi.fn(open);
    download = vi.fn();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TaskFileComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: MentorshipTaskFileService, useValue: { openFile, download } },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ taskId: id })), snapshot: { paramMap: convertToParamMap({ taskId: id }) } } },
        { provide: PLATFORM_ID, useValue: platform },
      ],
    });

    fixture = TestBed.createComponent(TaskFileComponent);
    fixture.detectChanges();
  };

  const byTestId = (id: string): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const clickCta = (stateId: string): void => {
    byTestId(stateId)?.querySelector<HTMLButtonElement>('button')?.click();
    fixture.detectChanges();
  };
  const httpError = (status: number): Observable<never> => throwError(() => new HttpErrorResponse({ status }));

  it('downloads a file browsers cannot show and names it once saved', () => {
    build();

    expect(openFile).toHaveBeenCalledWith(taskId);
    expect(byTestId('mentorship-task-file-downloaded')).not.toBeNull();
    expect(byTestId('mentorship-task-file-downloaded-message')?.textContent?.trim()).toBe('resume.docx is in your downloads.');
  });

  it('offers Download, should the browser save a PDF or text file rather than leave the page', () => {
    build({ open: () => of(shown) });

    expect(byTestId('mentorship-task-file-downloaded')).toBeNull();
    expect(byTestId('mentorship-task-file-opened-message')?.textContent?.trim()).toBe("If resume.pdf doesn't open, download it instead.");

    clickCta('mentorship-task-file-opened');

    expect(download).toHaveBeenCalledWith(taskId);
    expect(openFile).toHaveBeenCalledTimes(1);
  });

  it('shows the download in progress until the file arrives', () => {
    const file = new Subject<MentorshipTaskFileOpened>();
    build({ open: () => file.asObservable() });

    expect(byTestId('mentorship-task-file-downloading')).not.toBeNull();

    file.next(saved);
    file.complete();
    fixture.detectChanges();
    expect(byTestId('mentorship-task-file-downloaded')).not.toBeNull();
  });

  it('downloads the file again on Download again', () => {
    build();

    clickCta('mentorship-task-file-downloaded');

    expect(openFile).toHaveBeenCalledTimes(2);
  });

  it.each([
    [403, 'forbidden', "You don't have access to this file"],
    [404, 'not-found', 'This file is no longer available'],
    [503, 'error', 'Something went wrong'],
  ])('shows a %s as the %s state', (status, state, title) => {
    build({ open: () => httpError(status) });

    expect(byTestId(`mentorship-task-file-${state}`)?.textContent).toContain(title);
  });

  it('offers Sign in again, back to this page, when the session has ended', () => {
    build({ open: () => httpError(401) });

    const state = byTestId('mentorship-task-file-signed-out');
    expect(state?.textContent).toContain('Your session has expired');
    // The test router sits at `/`; in the app this is the page's own URL.
    expect(state?.querySelector('a')?.getAttribute('href')).toBe(`/login?returnTo=${encodeURIComponent('/')}`);
  });

  it('shows the error state, not Downloaded, when the answer holds no file', () => {
    build({ open: () => of(null) });

    expect(byTestId('mentorship-task-file-downloaded')).toBeNull();
    expect(byTestId('mentorship-task-file-error')).not.toBeNull();
  });

  it('tries again after a failure', () => {
    let calls = 0;
    build({ open: () => (++calls === 1 ? httpError(503) : of(saved)) });

    clickCta('mentorship-task-file-error');

    expect(openFile).toHaveBeenCalledTimes(2);
    expect(byTestId('mentorship-task-file-downloaded')).not.toBeNull();
  });

  it('shows not found, without a read, for a task id that is not a UUID', () => {
    build({ id: 'not-a-task' });

    expect(openFile).not.toHaveBeenCalled();
    expect(byTestId('mentorship-task-file-not-found')).not.toBeNull();
  });

  it('reads nothing on the server, which has no session cookie', () => {
    build({ platform: 'server' });

    expect(openFile).not.toHaveBeenCalled();
    expect(byTestId('mentorship-task-file-downloading')).not.toBeNull();
  });
});
