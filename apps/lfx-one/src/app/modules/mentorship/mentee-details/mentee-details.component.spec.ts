// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter } from '@angular/router';
import { environment } from '@environments/environment';
import { MentorshipApplicantTask, MentorshipMenteeDetails, MentorshipMenteeDetailsSide } from '@lfx-one/shared/interfaces';
import { MentorshipAdminService } from '@services/mentorship-admin.service';
import { MentorshipMentorService } from '@services/mentorship-mentor.service';
import { MentorshipService } from '@services/mentorship.service';
import { ProjectContextService } from '@services/project-context.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { BehaviorSubject, Observable, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AdminNoteSaveService } from '../services/admin-note-save.service';
import { MentorshipTaskFileService } from '../services/mentorship-task-file.service';
import { MenteeDetailsComponent } from './mentee-details.component';

const USER_ID = '6f1c2d3e-4a5b-4c6d-8e7f-901234567890';
const OTHER_PROGRAM_ID = '6b222222-2222-4222-8222-222222222222';

const details = (overrides: Partial<MentorshipMenteeDetails> = {}): MentorshipMenteeDetails => ({
  userId: USER_ID,
  name: 'Test Mentee',
  email: 'test.mentee@example.com',
  introduction: '<p>Hello <strong>there</strong></p><script>alert(1)</script>',
  country: 'EG',
  skills: ['Go', 'Kubernetes'],
  improvementSkills: ['Testing'],
  additionalNotes: 'Free on weekends.',
  linkedinUrl: 'https://www.linkedin.com/in/test-mentee',
  githubUrl: 'https://github.com/test-mentee',
  hasPublicPage: false,
  application: {
    id: 'app_1',
    programId: 'prog_1',
    programName: 'Test Program',
    termName: '2027 Spring',
    status: 'pending',
    prerequisitesDone: true,
    createdOn: '2026-11-14',
  },
  note: 'Strong screening call.',
  otherApplications: [
    { programId: 'prog_2', programName: 'Other One', status: 'declined', prerequisitesDone: true, createdOn: '2026-10-02' },
    { programId: 'prog_3', programName: 'Other Two', status: 'pending', prerequisitesDone: false, createdOn: '2026-09-01' },
  ],
  ...overrides,
});

const task = (overrides: Partial<MentorshipApplicantTask> = {}): MentorshipApplicantTask => ({
  id: 'tsk_1',
  name: 'Resume',
  description: 'Upload a resume.',
  status: 'submitted',
  prerequisite: true,
  createdOn: '2026-11-14T00:00:00Z',
  updatedOn: '2026-11-15T00:00:00Z',
  hasSubmission: true,
  ...overrides,
});

describe('MenteeDetailsComponent', () => {
  let fixture: ComponentFixture<MenteeDetailsComponent>;
  let getMenteeDetails: ReturnType<typeof vi.fn<(id: string) => Observable<MentorshipMenteeDetails>>>;
  let getApplicationTasks: ReturnType<typeof vi.fn<(id: string) => Observable<MentorshipApplicantTask[]>>>;
  let adminUpdateNote: ReturnType<typeof vi.fn<(id: string, note: string) => Observable<void>>>;
  let mentorUpdateNote: ReturnType<typeof vi.fn<(id: string, note: string) => Observable<void>>>;
  let dialogOpen: ReturnType<typeof vi.fn>;
  let params: BehaviorSubject<ParamMap>;

  const settle = (): void => {
    fixture.detectChanges();
    fixture.detectChanges();
  };

  const build = (
    options: {
      read?: Observable<MentorshipMenteeDetails>;
      side?: MentorshipMenteeDetailsSide;
      lens?: string;
      tab?: string;
      /** What the note dialog closes with. */
      dialogResult?: string;
    } = {}
  ): void => {
    getMenteeDetails = vi.fn(() => options.read ?? of(details()));
    getApplicationTasks = vi.fn(() => of([task()]));
    adminUpdateNote = vi.fn(() => of(undefined));
    mentorUpdateNote = vi.fn(() => of(undefined));
    dialogOpen = vi.fn(() => ({ onClose: of(options.dialogResult) }));
    params = new BehaviorSubject(convertToParamMap({ programId: 'prog_1', applicationId: 'app_1' }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [MenteeDetailsComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        { provide: DialogService, useValue: { open: dialogOpen } },
        { provide: MentorshipService, useValue: { getMenteeDetails, updateTask: vi.fn() } },
        { provide: MentorshipAdminService, useValue: { getApplicationTasks, updateApplicationNote: adminUpdateNote } },
        { provide: MentorshipMentorService, useValue: { updateApplicationNote: mentorUpdateNote } },
        { provide: MentorshipTaskFileService, useValue: { download: vi.fn(), view: vi.fn() } },
        { provide: ProjectContextService, useValue: { activeContext: () => ({ uid: 'uid', slug: 'gridflow' }) } },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: params,
            queryParamMap: of(convertToParamMap(options.tab ? { tab: options.tab } : {})),
            snapshot: { data: { side: options.side ?? 'admin', lens: options.lens } },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(MenteeDetailsComponent);
    settle();
  };

  const byId = (id: string): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="mentorship-mentee-details${id}"]`);
  const text = (id: string): string => (byId(id)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const click = (id: string): void => {
    byId(id)!.querySelector('button')!.click();
    settle();
  };

  it('shows who the mentee is and the application it was opened from', () => {
    build();

    expect(getMenteeDetails).toHaveBeenCalledWith('app_1');
    expect(text('-name')).toBe('Test Mentee');
    expect(text('-status')).toBe('Tasks Completed');
    expect(byId('-email')?.querySelector('a')?.getAttribute('href')).toBe('mailto:test.mentee@example.com');
    expect(text('-country')).toContain('Egypt');
    expect(text('-applied')).toBe('Applied Nov 14, 2026 · Test Program · 2027 Spring');
  });

  it('shows the profile answers, with the introduction sanitized and the private ones set apart', () => {
    build();

    expect(byId('-introduction')?.querySelector('strong')?.textContent).toBe('there');
    expect(byId('-introduction')?.querySelector('script')).toBeNull();
    expect(Array.from(byId('-skills')!.querySelectorAll('li')).map((chip) => chip.textContent)).toEqual(['Go', 'Kubernetes']);
    expect(byId('-private')?.contains(byId('-improvement'))).toBe(true);
    expect(byId('-private')?.contains(byId('-additional-notes'))).toBe(true);
    // The text keeps its line breaks, so spaces around it would show as an indent.
    expect(byId('-additional-notes')?.textContent).toBe(byId('-additional-notes')?.textContent?.trim());
    expect(text('-private')).toContain('Never shown on the public site');
    expect(byId('-linkedin')?.getAttribute('href')).toBe('https://www.linkedin.com/in/test-mentee');
    expect(byId('-github')?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('lists the applications in other programs in every status, in the order upstream sends them', () => {
    build();

    const rows = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="mentorship-mentee-details-other-row"]'));
    expect(rows.map((row) => Array.from(row.querySelectorAll('span')).map((span) => span.textContent?.trim()))).toEqual([
      ['Other One', 'Declined', 'Applied Oct 2, 2026'],
      ['Other Two', 'Applied', 'Applied Sep 1, 2026'],
    ]);
    expect(text('-other-count')).toBe('2');
  });

  it("opens another program's public page in a new tab from its name, and shows a name without a usable id as text", () => {
    const [first, second] = details().otherApplications;
    build({
      read: of(
        details({
          otherApplications: [
            { ...first, programId: OTHER_PROGRAM_ID },
            { ...second, programId: '' },
          ],
        })
      ),
    });

    const links = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="mentorship-mentee-details-other-program-link"]'));
    expect(links.map((link) => link.textContent?.trim())).toEqual(['Other One']);
    expect(links[0].getAttribute('href')).toBe(`${environment.urls.mentorship}/programs/${OTHER_PROGRAM_ID}`);
    expect(links[0].getAttribute('target')).toBe('_blank');
    expect(text('-other')).toContain('Other Two');
  });

  it('says so for everything the mentee left empty', () => {
    build({
      read: of(
        details({
          introduction: '<p></p>',
          country: '',
          skills: [],
          improvementSkills: [],
          additionalNotes: '',
          linkedinUrl: undefined,
          githubUrl: undefined,
          note: '',
          otherApplications: [],
        })
      ),
    });

    for (const id of ['introduction', 'skills', 'improvement', 'additional-notes', 'links', 'note', 'other']) {
      expect(byId(`-${id}-empty`), id).not.toBeNull();
    }
    expect(text('-country')).toContain('Country not added');
    expect(text('-note-edit')).toBe('Add note');
  });

  it('links to the public page only when upstream says the mentee has one', () => {
    build();
    expect(byId('-public-page')).toBeNull();

    build({ read: of(details({ hasPublicPage: true })) });
    expect(byId('-public-page')?.querySelector('a')?.getAttribute('href')).toBe(`${environment.urls.mentorship}/mentees/${USER_ID}`);
  });

  it.each([
    [{ side: 'admin', tab: 'past-mentees' }, '/mentorship/admin/prog_1?tab=past-mentees'],
    [{ side: 'admin', lens: 'project', tab: 'current-mentees' }, '/project/mentorship/prog_1?project=gridflow&tab=current-mentees'],
    [{ side: 'admin', lens: 'foundation' }, '/foundation/mentorship/prog_1?project=gridflow'],
    [{ side: 'mentor', tab: 'applicants' }, '/mentorship/mentor/programs/prog_1?tab=applicants'],
  ] as const)('goes back to the program and tab it was opened from: %o', (options, href) => {
    build(options);

    expect(text('-back')).toBe('Test Program');
    expect(byId('-back')?.querySelector('a')?.getAttribute('href')).toBe(href);
  });

  it('shows an introduction written before the rich editor as it was typed', () => {
    build({ read: of(details({ introduction: 'I know C, C++ & Go.\nTests: a < b.\n\nThanks' })) });

    const paragraphs = [...byId('-introduction')!.querySelectorAll('p')];
    expect(paragraphs.map((paragraph) => paragraph.textContent)).toEqual(['I know C, C++ & Go.Tests: a < b.', 'Thanks']);
    expect(paragraphs[0].querySelector('br')).not.toBeNull();
  });

  it.each([
    [403, '-no-access'],
    [404, '-not-found'],
    [500, '-load-error'],
  ])('shows its own state for a %i', (status, id) => {
    build({ read: throwError(() => new HttpErrorResponse({ status })) });

    expect(byId(id)).not.toBeNull();
    expect(byId('-header')).toBeNull();
  });

  it('reads as not found for an id the BFF refuses, and for an application of another program', () => {
    build({ read: throwError(() => new HttpErrorResponse({ status: 400, error: { code: 'VALIDATION_ERROR' } })) });
    expect(byId('-not-found')).not.toBeNull();

    build({ read: of(details({ application: { ...details().application, programId: 'prog_9' } })) });
    expect(byId('-not-found')).not.toBeNull();
    expect(byId('-header')).toBeNull();
  });

  it('shows the loading state, and reads again on Retry', () => {
    const read = new Subject<MentorshipMenteeDetails>();
    build({ read });
    expect(byId('-loading')).not.toBeNull();

    read.error(new HttpErrorResponse({ status: 500 }));
    settle();
    getMenteeDetails.mockReturnValue(of(details()));
    click('-retry');

    expect(text('-name')).toBe('Test Mentee');
  });

  it('keeps the page out of Session Replay, and what is clicked out of the action names', () => {
    build();
    const root = byId('')!;
    expect(root.getAttribute('data-dd-privacy')).toBe('mask');

    // RUM takes the name of the nearest element that has one.
    const actionName = (id: string): string | null | undefined => byId(id)?.closest('[data-dd-action-name]')?.getAttribute('data-dd-action-name');
    for (const id of ['-name', '-note-text', '-introduction', '-additional-notes']) expect(actionName(id)).toBe('Mentee details');
    for (const control of root.querySelectorAll('a, button')) {
      const name = control.closest('[data-dd-action-name]')?.getAttribute('data-dd-action-name');
      expect(name).toMatch(/^Mentee details .+/);
    }
  });

  describe('reads that overlap', () => {
    /** Answers each details read by hand, in the order asked. */
    const queueReads = (): Subject<MentorshipMenteeDetails>[] => {
      const reads: Subject<MentorshipMenteeDetails>[] = [];
      getMenteeDetails.mockImplementation(() => {
        const read = new Subject<MentorshipMenteeDetails>();
        reads.push(read);
        return read;
      });
      return reads;
    };
    const answer = (read: Subject<MentorshipMenteeDetails>, value: MentorshipMenteeDetails): void => {
      read.next(value);
      read.complete();
      settle();
    };

    it('drops a first read that answers after the refresh for an ended mentorship', () => {
      const first = new Subject<MentorshipMenteeDetails>();
      build({ read: first });
      const reads = queueReads();
      const noteSave = TestBed.inject(AdminNoteSaveService);
      noteSave.lock('app_1');
      noteSave.markLanded('app_1');

      answer(reads[0], details({ note: 'Dropped out.' }));
      answer(first, details({ note: 'before' }));

      expect(byId('-loading')).toBeNull();
      expect(text('-note-text')).toBe('Dropped out.');
      expect(noteSave.isLocked('app_1')).toBe(false);
    });

    it('settles the page when the refresh that replaced its first read fails', () => {
      build({ read: new Subject<MentorshipMenteeDetails>() });
      const reads = queueReads();
      TestBed.inject(AdminNoteSaveService).markLanded('app_1');

      reads[0].error(new HttpErrorResponse({ status: 500 }));
      settle();

      expect(byId('-load-error')).not.toBeNull();
    });

    it.each([
      [403, '-no-access'],
      [404, '-not-found'],
    ])('takes the page away when a refresh answers %i', (status, id) => {
      build();
      getMenteeDetails.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));

      TestBed.inject(AdminNoteSaveService).markLanded('app_1');
      settle();

      expect(byId(id)).not.toBeNull();
      expect(byId('-header')).toBeNull();
    });

    it('shows the status of the latest of two refreshes, whichever answers first', () => {
      build();
      const reads = queueReads();
      const patch = fixture.componentInstance['patchSavedTask'];
      patch('app_1', task({ status: 'pending' }));
      patch('app_1', task({ status: 'submitted' }));

      answer(reads[1], details({ application: { ...details().application, prerequisitesDone: true } }));
      answer(reads[0], details({ application: { ...details().application, prerequisitesDone: false } }));

      expect(text('-status')).toBe('Tasks Completed');
    });

    it('reads again from Edit when the read that unlocks the note failed', () => {
      build();
      const noteSave = TestBed.inject(AdminNoteSaveService);
      noteSave.lock('app_1');
      getMenteeDetails.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      noteSave.markLanded('app_1');
      settle();
      expect(text('-note-text')).toBe('Strong screening call.');

      getMenteeDetails.mockReturnValue(of(details({ note: 'Dropped out.' })));
      click('-note-edit');
      expect(dialogOpen).not.toHaveBeenCalled();
      expect(text('-note-text')).toBe('Dropped out.');

      click('-note-edit');
      expect(dialogOpen).toHaveBeenCalledTimes(1);
    });
  });

  describe('reviewer note', () => {
    it.each(['admin', 'mentor'] as const)('saves through the %s note route and shows the saved note', (side) => {
      build({ side, dialogResult: 'Accept.' });

      click('-note-edit');

      expect(dialogOpen).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ data: { personName: 'Test Mentee', note: 'Strong screening call.' } })
      );
      expect(side === 'admin' ? adminUpdateNote : mentorUpdateNote).toHaveBeenCalledWith('app_1', 'Accept.');
      expect(side === 'admin' ? mentorUpdateNote : adminUpdateNote).not.toHaveBeenCalled();
      expect(text('-note-text')).toBe('Accept.');
    });

    it.each([undefined, 'Strong screening call.'])('saves nothing when the dialog closes with %s', (dialogResult) => {
      build({ dialogResult });
      click('-note-edit');
      expect(adminUpdateNote).not.toHaveBeenCalled();
    });

    it('keeps the note when the save is refused, as while impersonating', () => {
      build({ dialogResult: 'Accept.' });
      adminUpdateNote.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));

      click('-note-edit');

      expect(byId('-note-text')?.textContent).toBe('Strong screening call.');
    });

    it('keeps the dialog shut while the note is saving', () => {
      build({ dialogResult: 'Accept.' });
      adminUpdateNote.mockReturnValue(new Subject<void>());

      click('-note-edit');
      click('-note-edit');

      expect(dialogOpen).toHaveBeenCalledTimes(1);
    });

    it('stays shut until the reason of an ended mentorship is in the note, then reads it', () => {
      build({ dialogResult: 'Accept.' });
      const noteSave = TestBed.inject(AdminNoteSaveService);
      noteSave.lock('app_1');
      click('-note-edit');
      expect(dialogOpen).not.toHaveBeenCalled();

      getMenteeDetails.mockReturnValue(of(details({ note: 'Strong screening call. Dropped out.' })));
      noteSave.markLanded('app_1');
      settle();

      expect(text('-note-text')).toBe('Strong screening call. Dropped out.');
      click('-note-edit');
      expect(dialogOpen).toHaveBeenCalledTimes(1);
    });
  });

  describe('tasks', () => {
    it('reads the tasks on the first View Tasks only, and hides them again', () => {
      build();
      expect(getApplicationTasks).not.toHaveBeenCalled();

      click('-view-tasks');
      expect(getApplicationTasks).toHaveBeenCalledWith('app_1');
      expect(text('-tasks')).toContain('Resume');

      click('-view-tasks');
      expect(byId('-tasks')).toBeNull();
      click('-view-tasks');
      expect(getApplicationTasks).toHaveBeenCalledTimes(1);
    });

    it('says so when there are none, and offers Retry when the read failed', () => {
      build();
      getApplicationTasks.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      click('-view-tasks');
      expect(byId('-tasks-error')).not.toBeNull();

      getApplicationTasks.mockReturnValue(of([]));
      click('-tasks-retry');
      expect(byId('-tasks-empty')).not.toBeNull();
    });

    it('writes a saved task into the list and reads the details again for the status', () => {
      build();
      click('-view-tasks');
      getMenteeDetails.mockReturnValue(of(details({ application: { ...details().application, prerequisitesDone: false } })));

      fixture.componentInstance['patchSavedTask']('app_1', task({ name: 'Resume v2', status: 'pending' }));
      settle();

      expect(text('-tasks')).toContain('Resume v2');
      expect(text('-status')).toBe('Applied');
    });

    it('reads the tasks again when a save lands while they are being read, so the list neither hangs nor shows the old one', () => {
      build();
      const first = new Subject<MentorshipApplicantTask[]>();
      getApplicationTasks.mockReturnValueOnce(first).mockReturnValueOnce(of([task({ name: 'Resume v2' })]));
      click('-view-tasks');

      fixture.componentInstance['patchSavedTask']('app_1', task({ name: 'Resume v2' }));
      first.next([task()]);
      settle();

      expect(getApplicationTasks).toHaveBeenCalledTimes(2);
      expect(text('-tasks')).toContain('Resume v2');
    });

    it('reads nothing for a save that lands after the page is gone', () => {
      build();
      getApplicationTasks.mockReturnValueOnce(new Subject<MentorshipApplicantTask[]>());
      click('-view-tasks');
      const patchSavedTask = fixture.componentInstance['patchSavedTask'];
      fixture.destroy();

      expect(() => patchSavedTask('app_1', task())).not.toThrow();
      expect(getApplicationTasks).toHaveBeenCalledTimes(1);
    });
  });

  it('starts over when the route moves to another application', () => {
    build();
    click('-view-tasks');
    getMenteeDetails.mockReturnValue(of(details({ name: 'Second Mentee', application: { ...details().application, id: 'app_2' } })));

    params.next(convertToParamMap({ programId: 'prog_1', applicationId: 'app_2' }));
    settle();

    expect(getMenteeDetails).toHaveBeenLastCalledWith('app_2');
    expect(text('-name')).toBe('Second Mentee');
    expect(byId('-tasks')).toBeNull();
  });
});
