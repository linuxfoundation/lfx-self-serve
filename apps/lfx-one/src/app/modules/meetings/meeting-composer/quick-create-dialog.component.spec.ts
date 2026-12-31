// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MEETING_TEMPLATES } from '@lfx-one/shared/constants';
import { MeetingType } from '@lfx-one/shared/enums';
import { CommitteeService } from '@services/committee.service';
import { MeetingService } from '@services/meeting.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { MessageService } from 'primeng/api';
import { Dialog } from 'primeng/dialog';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingComposerFormService } from './meeting-composer-form.service';
import { MeetingComposerService } from './meeting-composer.service';
import { QuickCreateDialogComponent } from './quick-create-dialog.component';

/**
 * Covers the type-driven prefill, which is the only behavior this dialog owns that the drawer does not.
 *
 * The template is stubbed: the subject is the constructor's `meeting_type` subscription, and rendering
 * the real markup would pull in both composed sections and the committee manager for nothing.
 */
describe('QuickCreateDialogComponent', () => {
  let fixture: ComponentFixture<QuickCreateDialogComponent>;
  let formService: MeetingComposerFormService;
  let composer: MeetingComposerService;

  const selectType = (meetingType: MeetingType): void => {
    formService.form().get('meeting_type')?.setValue(meetingType);
  };
  const valueOf = (control: string): unknown => formService.form().get(control)?.value;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        MeetingComposerService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: { getCommitteesByProjectOrThrow: () => of([]) } },
        { provide: MeetingService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        { provide: PersonaService, useValue: { currentPersona: () => null } },
      ],
    });
    TestBed.overrideComponent(QuickCreateDialogComponent, { set: { template: '', imports: [] } });

    composer = TestBed.inject(MeetingComposerService);
    composer.open({ mode: 'create', projectUid: 'project-1' });
    formService = TestBed.inject(MeetingComposerFormService);
    formService.initialize({ mode: 'create', projectUid: 'project-1' });

    fixture = TestBed.createComponent(QuickCreateDialogComponent);
    fixture.detectChanges();
  });

  it('prefills the title and agenda from the picked type', () => {
    selectType(MeetingType.BOARD);

    expect(valueOf('title')).toBeTruthy();
    expect(valueOf('description')).toBeTruthy();
  });

  it('prefills nothing for Other, whose templates describe occasions rather than the type', () => {
    // Guards the skip rather than an empty shelf: `Other` does ship templates, reachable from the
    // agenda field's Templates popover — they just aren't a sane guess for a catch-all type.
    expect(MEETING_TEMPLATES.some((group) => group.meetingType === MeetingType.OTHER)).toBe(true);

    selectType(MeetingType.OTHER);

    expect(valueOf('title')).toBe('');
    expect(valueOf('description')).toBe('');
  });

  // The counterpart to the test above. Leaving the previous type's prefill standing put a Board title
  // and a Board agenda under a meeting typed `Other`, with the "Pre-filled for this meeting type" hint
  // gone — so nothing on screen said where the text had come from or that it no longer matched.
  it('takes the previous type prefill back out when the organizer switches to Other', () => {
    selectType(MeetingType.BOARD);
    expect(valueOf('description')).toBeTruthy();

    selectType(MeetingType.OTHER);

    expect(valueOf('title')).toBe('');
    expect(valueOf('description')).toBe('');
  });

  // The reason the clear is guarded on `pristine` rather than run unconditionally: once the organizer
  // has written in the field it is theirs, and switching type must not throw it away.
  it('keeps an edited agenda when the organizer switches to Other', () => {
    selectType(MeetingType.BOARD);
    formService.form().get('description')?.setValue('My own agenda');
    formService.form().get('description')?.markAsDirty();

    selectType(MeetingType.OTHER);

    expect(valueOf('description')).toBe('My own agenda');
  });

  it('keeps an edited title when the organizer switches to Other', () => {
    selectType(MeetingType.BOARD);
    formService.form().get('title')?.setValue('Q3 planning');
    formService.form().get('title')?.markAsDirty();

    selectType(MeetingType.OTHER);

    expect(valueOf('title')).toBe('Q3 planning');
  });

  it('replaces the previous type prefill rather than layering the new one over it', () => {
    selectType(MeetingType.BOARD);
    const boardTitle = valueOf('title');

    selectType(MeetingType.TECHNICAL);

    expect(valueOf('title')).not.toBe(boardTitle);
    expect(valueOf('title')).toBeTruthy();
  });
  // Duration is the seeded control the chip scale does not fit: Maintainers is the only type whose
  // first template estimates a span a chip offers, and every other one lands on 70 minutes. Both
  // routes are pinned below, each starting from a chip the seeding has to visibly overwrite.
  it('seeds a template estimate that sits on the chip scale', () => {
    formService.setDuration(30);

    selectType(MeetingType.MAINTAINERS);

    expect(formService.effectiveDuration()).toBe(60);
    expect(fixture.componentInstance['prefilledDuration']()).toBe(true);
  });

  it('routes an off-chip template estimate into the custom-minutes input', () => {
    formService.setDuration(30);

    // Technical's first template estimates 70 minutes, which no chip offers. Skipping those left
    // nearly every type sitting on the plain form default, so the estimate is seeded regardless and
    // `setDuration` puts it where an off-chip value belongs.
    selectType(MeetingType.TECHNICAL);

    expect(formService.effectiveDuration()).toBe(70);
    expect(valueOf('duration')).toBe('custom');
    expect(valueOf('customDuration')).toBe(70);
    expect(fixture.componentInstance['prefilledDuration']()).toBe(true);
  });

  // The value clears back to the same default it was seeded from, so the hint is the only thing that
  // moves — and the hint is the whole point: it claims the number came from the type.
  it('takes the duration hint back out when the organizer switches to Other', () => {
    selectType(MeetingType.MAINTAINERS);
    expect(fixture.componentInstance['prefilledDuration']()).toBe(true);

    selectType(MeetingType.OTHER);

    expect(fixture.componentInstance['prefilledDuration']()).toBe(false);
  });

  it('keeps a duration the organizer set themselves', () => {
    formService.setDuration(120);
    formService.form().get('duration')?.markAsDirty();

    selectType(MeetingType.MAINTAINERS);

    expect(formService.effectiveDuration()).toBe(120);
    expect(fixture.componentInstance['prefilledDuration']()).toBe(false);
  });

  // An off-chip seed leaves `duration` parked on `'custom'` and pristine, because the only control
  // the organizer can reach in that shape is `customDuration`. Reading `duration` alone called that
  // edit untouched and threw it away on the next type switch.
  it('keeps custom minutes the organizer typed over an off-chip template estimate', () => {
    selectType(MeetingType.TECHNICAL);
    expect(valueOf('customDuration')).toBe(70);

    formService.form().get('customDuration')?.setValue(95);
    formService.form().get('customDuration')?.markAsDirty();

    selectType(MeetingType.BOARD);

    expect(formService.effectiveDuration()).toBe(95);
    expect(valueOf('duration')).toBe('custom');
    expect(fixture.componentInstance['prefilledDuration']()).toBe(false);
  });

  it('closes the composer when the organizer dismisses the dialog', () => {
    composer.open({ mode: 'create', projectUid: 'project-1', variant: 'quick' });

    fixture.componentInstance['onVisibleChange'](false);

    expect(composer.isOpen()).toBe(false);
  });

  // The handoff to the drawer unmounts this dialog. An unmount that still routed through `close()`
  // would take the composer down with it, so the organizer would ask for the advanced surface and get
  // an empty screen — hence the variant guard rather than a bare `close()`.
  it('leaves the composer open when the dialog closes behind the drawer handoff', () => {
    composer.open({ mode: 'create', projectUid: 'project-1', variant: 'quick' });
    composer.switchToAdvanced();

    fixture.componentInstance['onVisibleChange'](false);

    expect(composer.isOpen()).toBe(true);
  });

  // Both footer actions are announcements, not the action itself: saving and surface-switching each
  // need the composer service and the form service held together, which only the host does.
  it('announces create rather than saving from the dialog', () => {
    const emitted = vi.fn();
    fixture.componentInstance.create.subscribe(emitted);

    fixture.componentInstance['onCreate']();

    expect(emitted).toHaveBeenCalledTimes(1);
  });

  it('announces the drawer handoff rather than performing it', () => {
    const emitted = vi.fn();
    fixture.componentInstance.switchToAdvanced.subscribe(emitted);

    fixture.componentInstance['onSwitchToAdvanced']();

    expect(emitted).toHaveBeenCalledTimes(1);
  });
});

/**
 * Covers the same save-in-flight freeze the drawer carries, on the surface that shares its submit path.
 *
 * `onSubmit()` on the host is wired to this dialog's `(create)` output, so the window where the meeting
 * payload has already been prepared and the guests have not yet been written is identical here. Only
 * the controls differ — a dialog's way out is its mask, its X and Escape rather than a drawer's — which
 * is why it gets its own render rather than being taken as read from the host spec.
 */
describe('QuickCreateDialogComponent — frozen while a save is in flight', () => {
  let fixture: ComponentFixture<QuickCreateDialogComponent>;
  let formService: MeetingComposerFormService;

  const flush = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
  };

  // Queried off the document: `p-dialog` renders into an overlay outside the host element.
  const body = (): HTMLElement | null => document.querySelector('[data-testid="quick-create-body"]');
  const typeChips = (): HTMLButtonElement[] =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('[data-testid^="quick-create-type-"]')).filter((el) => el.tagName === 'BUTTON');
  const cancelButton = (): HTMLButtonElement | null => document.querySelector('[data-testid="quick-create-cancel"] button');
  const submitButton = (): HTMLButtonElement | null => document.querySelector('[data-testid="quick-create-submit"] button');
  const switchToAdvanced = (): HTMLButtonElement | null => document.querySelector('[data-testid="quick-create-switch-advanced"]');

  /** The live `p-dialog`, so the three dismissal inputs can be read as PrimeNG resolved them. */
  const dialog = (): Dialog => fixture.debugElement.query(By.directive(Dialog)).componentInstance;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        // `p-dialog` binds synthetic animation listeners, which throw without an animations module.
        provideNoopAnimations(),
        MeetingComposerFormService,
        MeetingComposerService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: { getCommittees: vi.fn(() => of([])), getCommitteesByProjectOrThrow: () => of([]) } },
        { provide: MeetingService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        { provide: PersonaService, useValue: { currentPersona: () => null } },
      ],
    });
    // `add`, not `set`: this suite renders the real markup, and the override only has to put the
    // component in the queue so `compileComponents` awaits the deferred metadata its template creates.
    TestBed.overrideComponent(QuickCreateDialogComponent, { add: { providers: [] } });
    await TestBed.compileComponents();

    const composer = TestBed.inject(MeetingComposerService);
    composer.open({ mode: 'create', projectUid: 'project-1', variant: 'quick' });
    formService = TestBed.inject(MeetingComposerFormService);
    formService.initialize({ mode: 'create', projectUid: 'project-1' });

    fixture = TestBed.createComponent(QuickCreateDialogComponent);
    await flush();
  });

  it('leaves the form editable and every way out open while nothing is saving', async () => {
    expect(body()?.hasAttribute('inert')).toBe(false);
    expect(cancelButton()?.disabled).toBe(false);
    expect(dialog().closable).toBe(true);
    expect(dialog().closeOnEscape).toBe(true);
    // A click on the mask never closes the dialog — only the X, Cancel or Escape do.
    expect(dialog().dismissableMask).toBe(false);
  });

  it('freezes the fields and closes every way out for the length of the save', async () => {
    formService.submitting.set(true);
    await flush();

    expect(body()?.hasAttribute('inert')).toBe(true);
    expect(cancelButton()?.disabled).toBe(true);
    expect(dialog().closable).toBe(false);
    expect(dialog().closeOnEscape).toBe(false);
    expect(dialog().dismissableMask).toBe(false);
    // The type chips live in the header, outside the body's `inert` freeze, so they carry their own guard:
    // switching type mid-save would reseed the form after the payload snapshot.
    expect(typeChips().length).toBeGreaterThan(0);
    expect(typeChips().every((chip) => chip.disabled)).toBe(true);
  });

  it('holds the way over to the drawer shut too', async () => {
    formService.submitting.set(true);
    await flush();

    // Switching to advanced hands the same form to the drawer mid-write, which is the one way out of
    // this dialog that does not close the composer — and so the one the freeze would otherwise miss.
    expect(switchToAdvanced()?.disabled).toBe(true);
  });

  it('keeps Create meeting reachable, because the spinner lives on it', async () => {
    formService.submitting.set(true);
    await flush();

    const submit = submitButton();
    expect(submit).not.toBeNull();
    expect(submit!.closest('[inert]')).toBeNull();
  });

  it('gives the dialog back the moment the save settles', async () => {
    formService.submitting.set(true);
    await flush();
    formService.submitting.set(false);
    await flush();

    // A failed create leaves the dialog open over the organizer's answers, so the freeze has to lift
    // with the request rather than latch.
    expect(body()?.hasAttribute('inert')).toBe(false);
    expect(cancelButton()?.disabled).toBe(false);
    // A click on the mask never closes the dialog — only the X, Cancel or Escape do.
    expect(dialog().dismissableMask).toBe(false);
    expect(typeChips().some((chip) => chip.disabled)).toBe(false);
  });
});
