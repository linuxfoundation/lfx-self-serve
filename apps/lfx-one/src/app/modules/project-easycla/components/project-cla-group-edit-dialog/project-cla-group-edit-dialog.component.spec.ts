// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { PROJECT_CLA_EDIT_COPY, PROJECT_CLA_WIZARD_COPY } from '@lfx-one/shared/constants';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectClaGroupEditDialogComponent } from './project-cla-group-edit-dialog.component';

describe('ProjectClaGroupEditDialogComponent (#6717)', () => {
  let close: ReturnType<typeof vi.fn>;

  function create(data = { name: 'Synthetic CLA', description: 'For Synthetic projects' }) {
    TestBed.configureTestingModule({
      providers: [
        { provide: DynamicDialogRef, useValue: { close } },
        { provide: DynamicDialogConfig, useValue: { data } },
      ],
    });
    const fixture = TestBed.createComponent(ProjectClaGroupEditDialogComponent);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const type = (testId: string, value: string): void => {
      const input = root.querySelector<HTMLInputElement>(`[data-testid="${testId}"] input`) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const button = (testId: string): HTMLButtonElement => root.querySelector<HTMLButtonElement>(`[data-testid="${testId}"] button`) as HTMLButtonElement;
    const text = (testId: string): string | null => root.querySelector(`[data-testid="${testId}"]`)?.textContent?.trim() ?? null;
    return { root, type, button, text };
  }

  beforeEach(() => {
    close = vi.fn();
  });

  it("opens with the CLA Group's name and description, and Save off until something changes", () => {
    const { root, button } = create();

    expect(root.querySelector<HTMLInputElement>('[data-testid="project-cla-group-edit-name"] input')?.value).toBe('Synthetic CLA');
    expect(root.querySelector<HTMLInputElement>('[data-testid="project-cla-group-edit-description"] input')?.value).toBe('For Synthetic projects');
    expect(button('project-cla-group-edit-save').disabled).toBe(true);
  });

  it('closes with the trimmed new values on Save', () => {
    const { type, button } = create();

    type('project-cla-group-edit-name', '  Renamed CLA ');
    type('project-cla-group-edit-description', ' New text ');
    button('project-cla-group-edit-save').click();

    expect(close).toHaveBeenCalledWith({ name: 'Renamed CLA', description: 'New text' });
  });

  it("shows the wizard's message for a name that is not valid and keeps Save off", () => {
    const { type, button, text } = create();

    type('project-cla-group-edit-name', ' ');

    expect(text('project-cla-group-edit-name-error')).toBe(PROJECT_CLA_WIZARD_COPY.nameErrors.required);
    expect(button('project-cla-group-edit-save').disabled).toBe(true);
  });

  it('does not let a description be emptied, because EasyCLA cannot remove one', () => {
    const { type, button, text } = create();

    type('project-cla-group-edit-description', '');

    expect(text('project-cla-group-edit-description-error')).toBe(PROJECT_CLA_EDIT_COPY.descriptionCannotBeRemoved);
    expect(button('project-cla-group-edit-save').disabled).toBe(true);
  });

  it('accepts an empty description for a CLA Group that has none', () => {
    const { type, button } = create({ name: 'Synthetic CLA', description: '' });

    type('project-cla-group-edit-name', 'Renamed CLA');
    button('project-cla-group-edit-save').click();

    expect(close).toHaveBeenCalledWith({ name: 'Renamed CLA', description: '' });
  });

  it('closes with nothing on Close', () => {
    const { type, button } = create();

    type('project-cla-group-edit-name', 'Renamed CLA');
    button('project-cla-group-edit-close').click();

    expect(close).toHaveBeenCalledWith(null);
  });
});
