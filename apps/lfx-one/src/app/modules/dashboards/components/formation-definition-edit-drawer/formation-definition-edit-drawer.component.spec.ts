// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FORMATION_DEFINITION_ERROR_MESSAGES } from '@lfx-one/shared/constants';
import type { FormationDefinition } from '@lfx-one/shared/interfaces';
import { ProjectService } from '@services/project.service';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { FormationDefinitionEditDrawerComponent } from './formation-definition-edit-drawer.component';

const STORED: FormationDefinition = {
  uid: 'proj-1',
  software_license: 'MIT',
  governance_document_url: 'https://cascade-data.example/governance',
  updated_at: '2026-02-01T00:00:00Z',
};

/** The drawer keeps its form state in protected signals; tests drive them the way the bound uikit controls do. */
interface DrawerState {
  softwareLicense: { (): string; set(value: string): void };
  dataLicense: { set(value: string): void };
  governanceUrl: { set(value: string): void };
  hasRepositories: { (): boolean; set(value: boolean): void };
  governanceUrlError(): string;
  errorMessage(): string | null;
  conflict(): boolean;
  loadFailed(): boolean;
  onSave(): void;
}

describe('FormationDefinitionEditDrawerComponent', () => {
  let fixture: ComponentFixture<FormationDefinitionEditDrawerComponent>;
  const state = (): DrawerState => fixture.componentInstance as unknown as DrawerState;

  async function render(options: { stored?: FormationDefinition; etag?: string; save?: ReturnType<typeof vi.fn> } = {}) {
    TestBed.resetTestingModule();
    const getFormationDefinition = vi.fn(() => of({ definition: options.stored ?? STORED, etag: options.etag ?? '5' }));
    const save = options.save ?? vi.fn(() => of(undefined));
    const add = vi.fn();
    const close = vi.fn();

    await TestBed.configureTestingModule({
      imports: [FormationDefinitionEditDrawerComponent],
      providers: [
        provideNoopAnimations(),
        { provide: DIALOG_DATA, useValue: { projectUid: 'proj-1', save } },
        { provide: DialogRef, useValue: { close, id: 'dialog-1' } },
        { provide: MessageService, useValue: { add } },
        { provide: ProjectService, useValue: { getFormationDefinition } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(FormationDefinitionEditDrawerComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    return { save, add, close };
  }

  it('fills the form from the stored fields, treating unset repositories as yes', async () => {
    await render();

    expect(state().softwareLicense()).toBe('MIT');
    expect(state().hasRepositories()).toBe(true);
  });

  it('sends nothing when nothing changed', async () => {
    const { save, add } = await render();

    state().onSave();

    expect(save).not.toHaveBeenCalled();
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Nothing to save' }));
  });

  it('sends every set field with the version, so unchanged ones are kept, and closes', async () => {
    const { save, close } = await render();

    state().dataLicense.set('CC0-1.0');
    state().onSave();

    expect(save).toHaveBeenCalledWith(
      { software_license: 'MIT', data_license: 'CC0-1.0', governance_document_url: 'https://cascade-data.example/governance' },
      '5'
    );
    expect(close).toHaveBeenCalledWith(true);
  });

  it('leaves a cleared field out and sends repositories once switched off', async () => {
    const { save } = await render();

    state().softwareLicense.set('');
    state().hasRepositories.set(false);
    state().onSave();

    expect(save).toHaveBeenCalledWith({ governance_document_url: 'https://cascade-data.example/governance', has_repositories: false }, '5');
  });

  it('keeps a stored repositories answer when it is switched back on', async () => {
    const { save } = await render({ stored: { uid: 'proj-1', has_repositories: false } });

    state().hasRepositories.set(true);
    state().onSave();

    expect(save).toHaveBeenCalledWith({ has_repositories: true }, '5');
  });

  it('flags a web address without http and does not save', async () => {
    const { save } = await render();

    state().governanceUrl.set('cascade-data.example');
    state().onSave();

    expect(state().governanceUrlError()).toBe(FORMATION_DEFINITION_ERROR_MESSAGES.invalidUrl);
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    [412, FORMATION_DEFINITION_ERROR_MESSAGES.conflict, true],
    [403, FORMATION_DEFINITION_ERROR_MESSAGES.notAllowed, false],
    [500, FORMATION_DEFINITION_ERROR_MESSAGES.generic, false],
  ])('stays open and explains a %i', async (status, message, conflict) => {
    const save = vi.fn(() => throwError(() => new HttpErrorResponse({ status })));
    const { close } = await render({ save });

    state().dataLicense.set('CC0-1.0');
    state().onSave();

    expect(state().errorMessage()).toBe(message);
    expect(state().conflict()).toBe(conflict);
    expect(close).not.toHaveBeenCalled();
  });

  it('does not offer to save when the read carries no version', async () => {
    const { save } = await render({ etag: '' });

    state().onSave();

    expect(state().loadFailed()).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });
});
