// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PROJECT_ICLA_INVALIDATE_DIALOG_COPY } from '@lfx-one/shared/constants';
import type { ProjectIclaSignature } from '@lfx-one/shared/interfaces';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectIclaInvalidateDialogComponent } from './project-icla-invalidate-dialog.component';

@Component({ selector: 'lfx-project-icla-invalidate-dialog-state-only', template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class StateOnlyDialogComponent extends ProjectIclaInvalidateDialogComponent {
  public setReason(value: string): void {
    this.form.controls.reason.setValue(value);
  }
  public get canConfirm(): boolean {
    return this.reason() !== null;
  }
  public get tooShort(): boolean {
    return this.showTooShort();
  }
  public confirm(): void {
    this.onConfirm();
  }
  public cancel(): void {
    this.onCancel();
  }
}

const SIGNATURE: ProjectIclaSignature = {
  signatureId: '00000000-0000-4000-8000-0000000000d1',
  userId: '00000000-0000-4000-8000-0000000000b1',
  lfUsername: 'contributor',
  githubUsername: 'contributor-gh',
  gitlabUsername: '',
  name: 'Sample Contributor',
  docusignName: 'S. Contributor',
  email: 'contributor@example.org',
  signedOn: '2026-03-01T10:00:00Z',
  status: 'active',
  invalidatedAt: null,
  invalidatedBy: null,
  invalidationReason: null,
};

describe('ProjectIclaInvalidateDialogComponent (#6713)', () => {
  let close: ReturnType<typeof vi.fn>;

  const providers = (signature: ProjectIclaSignature | null) => [
    { provide: DynamicDialogRef, useValue: { close } },
    { provide: DynamicDialogConfig, useValue: { data: signature ? { signature } : undefined } },
  ];

  beforeEach(() => {
    close = vi.fn();
  });

  describe('state', () => {
    const create = (signature: ProjectIclaSignature | null = SIGNATURE): StateOnlyDialogComponent => {
      TestBed.configureTestingModule({ providers: providers(signature) });
      return TestBed.createComponent(StateOnlyDialogComponent).componentInstance;
    };

    it('needs a reason of at least five characters before it can confirm', () => {
      const dialog = create();

      expect(dialog.canConfirm).toBe(false);
      expect(dialog.tooShort).toBe(false);
      dialog.setReason('Typo');
      expect(dialog.canConfirm).toBe(false);
      expect(dialog.tooShort).toBe(true);
      dialog.setReason('Typo.');
      expect(dialog.canConfirm).toBe(true);
      expect(dialog.tooShort).toBe(false);
    });

    it('closes with the trimmed reason on confirm', () => {
      const dialog = create();
      dialog.setReason('  Covered by the company CCLA  ');

      dialog.confirm();

      expect(close).toHaveBeenCalledWith({ reason: 'Covered by the company CCLA' });
    });

    it('does not close on confirm while the reason is too short', () => {
      const dialog = create();
      dialog.setReason('abc');

      dialog.confirm();

      expect(close).not.toHaveBeenCalled();
    });

    it('closes with null on cancel', () => {
      create().cancel();

      expect(close).toHaveBeenCalledWith(null);
    });

    it('cannot confirm without a record', () => {
      const dialog = create(null);
      dialog.setReason('Covered by the company CCLA');

      dialog.confirm();

      expect(close).not.toHaveBeenCalled();
    });
  });

  it('shows the record, a required reason field and the email notice', async () => {
    TestBed.configureTestingModule({ providers: providers(SIGNATURE) });
    const fixture = TestBed.createComponent(ProjectIclaInvalidateDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('[data-testid="project-icla-invalidate-dialog-record"]')?.textContent).toContain('contributor@example.org');
    const reason = element.querySelector('#project-icla-invalidate-dialog-reason');
    expect(reason?.getAttribute('aria-required')).toBe('true');
    expect(reason?.getAttribute('maxlength')).toBe('500');
    expect(element.querySelector('label[for="project-icla-invalidate-dialog-reason"]')?.textContent).toContain(PROJECT_ICLA_INVALIDATE_DIALOG_COPY.reasonLabel);
    expect(element.querySelector('[data-testid="project-icla-invalidate-dialog-email-notice"]')?.textContent).toContain(
      PROJECT_ICLA_INVALIDATE_DIALOG_COPY.emailNotice
    );
  });

  it('counts the reason the way the field limit does, so the counter reaches the limit when the field stops', async () => {
    TestBed.configureTestingModule({ providers: providers(SIGNATURE) });
    const fixture = TestBed.createComponent(ProjectIclaInvalidateDialogComponent);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const reason = element.querySelector<HTMLTextAreaElement>('#project-icla-invalidate-dialog-reason');

    reason!.value = 'Signed twice 😀';
    reason!.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(element.querySelector('[data-testid="project-icla-invalidate-dialog-count"]')?.textContent?.trim()).toBe('15/500');
  });

  it('shows a date-only signed date on its calendar day', () => {
    TestBed.configureTestingModule({ providers: providers({ ...SIGNATURE, signedOn: '2026-03-02' }) });
    const fixture = TestBed.createComponent(ProjectIclaInvalidateDialogComponent);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="project-icla-invalidate-dialog-record"]')?.textContent).toContain('Mar 2, 2026');
  });

  it('keeps the dialog out of Session Replay', () => {
    TestBed.configureTestingModule({ providers: providers(SIGNATURE) });
    const fixture = TestBed.createComponent(ProjectIclaInvalidateDialogComponent);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="project-icla-invalidate-dialog"]')?.getAttribute('data-dd-privacy')).toBe(
      'mask'
    );
  });
});
