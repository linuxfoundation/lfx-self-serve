// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MentorshipTaskFileService } from '../services/mentorship-task-file.service';
import { TaskFileComponent } from './task-file.component';

describe('TaskFileComponent', () => {
  const taskId = '4d3c2b1a-0000-4000-8000-0000000000ab';

  let fixture: ComponentFixture<TaskFileComponent>;
  let saveFile: ReturnType<typeof vi.fn>;

  const build = (options: { id?: string; save?: () => Observable<string | null>; platform?: string } = {}): void => {
    const { id = taskId, save = () => of('resume.pdf'), platform = 'browser' } = options;
    saveFile = vi.fn(save);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TaskFileComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: MentorshipTaskFileService, useValue: { saveFile } },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ taskId: id })) } },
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

  it('downloads the file on opening and names it once saved', () => {
    build();

    expect(saveFile).toHaveBeenCalledWith(taskId);
    expect(byTestId('mentorship-task-file-downloaded')).not.toBeNull();
    expect(byTestId('mentorship-task-file-downloaded-message')?.textContent?.trim()).toBe('resume.pdf is in your downloads.');
  });

  it('shows the download in progress until the file arrives', () => {
    const file = new Subject<string>();
    build({ save: () => file.asObservable() });

    expect(byTestId('mentorship-task-file-downloading')).not.toBeNull();

    file.next('resume.pdf');
    file.complete();
    fixture.detectChanges();
    expect(byTestId('mentorship-task-file-downloaded')).not.toBeNull();
  });

  it('downloads the file again on Download again', () => {
    build();

    clickCta('mentorship-task-file-downloaded');

    expect(saveFile).toHaveBeenCalledTimes(2);
  });

  it.each([
    [403, 'forbidden', "You don't have access to this file"],
    [404, 'not-found', 'This file is no longer available'],
    [503, 'error', 'Something went wrong'],
  ])('shows a %s as the %s state', (status, state, title) => {
    build({ save: () => httpError(status) });

    expect(byTestId(`mentorship-task-file-${state}`)?.textContent).toContain(title);
  });

  it('offers Sign in again, back to this page, when the session has ended', () => {
    build({ save: () => httpError(401) });

    const state = byTestId('mentorship-task-file-signed-out');
    expect(state?.textContent).toContain('Your session has expired');
    // The test router sits at `/`; in the app this is the page's own URL.
    expect(state?.querySelector('a')?.getAttribute('href')).toBe(`/login?returnTo=${encodeURIComponent('/')}`);
  });

  it('shows the error state, not Downloaded, when the answer holds no file', () => {
    build({ save: () => of(null) });

    expect(byTestId('mentorship-task-file-downloaded')).toBeNull();
    expect(byTestId('mentorship-task-file-error')).not.toBeNull();
  });

  it('tries again after a failure', () => {
    let calls = 0;
    build({ save: () => (++calls === 1 ? httpError(503) : of('resume.pdf')) });

    clickCta('mentorship-task-file-error');

    expect(saveFile).toHaveBeenCalledTimes(2);
    expect(byTestId('mentorship-task-file-downloaded')).not.toBeNull();
  });

  it('shows not found, without a read, for a task id that is not a UUID', () => {
    build({ id: 'not-a-task' });

    expect(saveFile).not.toHaveBeenCalled();
    expect(byTestId('mentorship-task-file-not-found')).not.toBeNull();
  });

  it('reads nothing on the server, which has no session cookie', () => {
    build({ platform: 'server' });

    expect(saveFile).not.toHaveBeenCalled();
    expect(byTestId('mentorship-task-file-downloading')).not.toBeNull();
  });
});
