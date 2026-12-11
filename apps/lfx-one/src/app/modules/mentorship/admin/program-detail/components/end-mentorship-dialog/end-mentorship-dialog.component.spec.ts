// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MentorshipEndMentorshipDialogData } from '@lfx-one/shared/interfaces';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EndMentorshipDialogComponent } from './end-mentorship-dialog.component';

describe('EndMentorshipDialogComponent', () => {
  let fixture: ComponentFixture<EndMentorshipDialogComponent>;
  let close: ReturnType<typeof vi.fn>;

  const build = (data: MentorshipEndMentorshipDialogData | undefined = { personName: 'Alex Rivera' }): void => {
    close = vi.fn();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [EndMentorshipDialogComponent],
      providers: [provideNoopAnimations(), { provide: DynamicDialogRef, useValue: { close } }, { provide: DynamicDialogConfig, useValue: { data } }],
    });

    fixture = TestBed.createComponent(EndMentorshipDialogComponent);
    fixture.detectChanges();
  };

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (testId: string): string | undefined => element().querySelector(`[data-testid="${testId}"]`)?.textContent?.replace(/\s+/g, ' ').trim();
  const confirm = (): void => {
    element().querySelector<HTMLButtonElement>('[data-testid="mentorship-admin-end-mentorship-confirm"] button')?.click();
    fixture.detectChanges();
  };

  beforeEach(() => build());

  it('names the mentee and offers the four reasons, each with its status, whether the mentee can apply again, and whether they are emailed', () => {
    expect(text('mentorship-admin-end-mentorship-dialog')).toContain('Alex Rivera');
    expect(text('mentorship-admin-end-mentorship-reason-dropped_out')).toBe("The mentee left or stopped responding Dropped out · Can't apply again · No email");
    expect(text('mentorship-admin-end-mentorship-reason-removed')).toBe(
      "We asked the mentee to stop due to poor performance Removed · Can't apply again · No email"
    );
    expect(text('mentorship-admin-end-mentorship-reason-admin_withdrawn')).toBe(
      "A reason outside the mentee's control Withdrawn by admin · Can apply again · Mentee is emailed"
    );
    expect(text('mentorship-admin-end-mentorship-reason-declined')).toBe('The mentee was accepted by mistake Declined · Can apply again · Mentee is emailed');
  });

  it('asks for no health or family details, since mentors can read the note', () => {
    expect(text('mentorship-admin-end-mentorship-note-hint')).toContain("Don't include health or family details: the program's mentors can read this note.");
  });

  it('labels the note as an optional additional note', () => {
    expect(text('mentorship-admin-end-mentorship-dialog')).toContain('Additional note');
    expect(text('mentorship-admin-end-mentorship-note-hint')).toContain('Optional.');
  });

  it('stays open and asks for a reason until one is chosen', () => {
    confirm();

    expect(close).not.toHaveBeenCalled();
    expect(text('mentorship-admin-end-mentorship-reason-error')).toBe('Choose a reason to continue.');
  });

  it('sends the reason alone as the note when no additional note is given', () => {
    fixture.componentInstance['form'].controls.status.setValue('admin_withdrawn');
    confirm();

    expect(close).toHaveBeenCalledWith({ status: 'admin_withdrawn', note: "A reason outside the mentee's control" });
  });

  it('treats an additional note of only whitespace as none', () => {
    const form = fixture.componentInstance['form'];
    form.controls.status.setValue('dropped_out');
    form.controls.note.setValue('   \n ');
    confirm();

    expect(close).toHaveBeenCalledWith({ status: 'dropped_out', note: 'The mentee left or stopped responding' });
  });

  it('caps the additional note at 500 characters, since upstream appends it to the reviewer note', () => {
    const form = fixture.componentInstance['form'];
    form.controls.status.setValue('dropped_out');
    form.controls.note.setValue('x'.repeat(501));
    confirm();

    expect(close).not.toHaveBeenCalled();
    expect(form.controls.note.hasError('maxlength')).toBe(true);
  });

  it('sends the reason followed by the trimmed additional note', () => {
    const form = fixture.componentInstance['form'];
    form.controls.status.setValue('admin_withdrawn');
    form.controls.note.setValue('  Moved to another country.  ');
    confirm();

    expect(close).toHaveBeenCalledWith({ status: 'admin_withdrawn', note: "A reason outside the mentee's control Moved to another country." });
  });

  it('closes with no value when cancelled, so the caller writes nothing', () => {
    fixture.componentInstance['form'].controls.status.setValue('removed');
    fixture.componentInstance['onCancel']();

    expect(close).toHaveBeenCalledWith();
  });

  it('renders without dialog data', () => {
    build(undefined);

    expect(element().querySelector('[data-testid="mentorship-admin-end-mentorship-dialog"]')).not.toBeNull();
  });
});
