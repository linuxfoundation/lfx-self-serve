// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { PROJECT_CLA_WIZARD_COPY } from '@lfx-one/shared/constants';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectClaTemplateEditDialogComponent } from './project-cla-template-edit-dialog.component';

describe('ProjectClaTemplateEditDialogComponent (#6717)', () => {
  let close: ReturnType<typeof vi.fn>;

  function create() {
    TestBed.configureTestingModule({
      providers: [
        { provide: DynamicDialogRef, useValue: { close } },
        { provide: DynamicDialogConfig, useValue: { data: { templateName: 'Apache Style', projectName: 'Synthetic Project' } } },
      ],
    });
    const fixture = TestBed.createComponent(ProjectClaTemplateEditDialogComponent);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const type = (value: string): void => {
      const input = root.querySelector<HTMLInputElement>('[data-testid="project-cla-template-edit-email"] input') as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const button = (testId: string): HTMLButtonElement => root.querySelector<HTMLButtonElement>(`[data-testid="${testId}"] button`) as HTMLButtonElement;
    const text = (testId: string): string | null => root.querySelector(`[data-testid="${testId}"]`)?.textContent?.trim() ?? null;
    return { type, button, text };
  }

  beforeEach(() => {
    close = vi.fn();
  });

  it('shows the template and the project the documents are generated for, and starts with an empty e-mail', () => {
    const { button, text } = create();

    expect(text('project-cla-template-edit-template')).toBe('Apache Style');
    expect(text('project-cla-template-edit-project')).toBe('Synthetic Project');
    expect(text('project-cla-template-edit-email-error')).toBeNull();
    expect(button('project-cla-template-edit-save').disabled).toBe(true);
  });

  it('says so for an e-mail that is not valid and keeps Update Template off', () => {
    const { type, button, text } = create();

    type('not an address');

    expect(text('project-cla-template-edit-email-error')).toBe(PROJECT_CLA_WIZARD_COPY.emailInvalid);
    expect(button('project-cla-template-edit-save').disabled).toBe(true);
  });

  it('closes with the trimmed e-mail on Update Template', () => {
    const { type, button } = create();

    type(' cla@example.org ');
    button('project-cla-template-edit-save').click();

    expect(close).toHaveBeenCalledWith({ contactEmail: 'cla@example.org' });
  });

  it('closes with nothing on Cancel', () => {
    const { type, button } = create();

    type('cla@example.org');
    button('project-cla-template-edit-cancel').click();

    expect(close).toHaveBeenCalledWith(null);
  });
});
