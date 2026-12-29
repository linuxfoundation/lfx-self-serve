// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { DocumentFormEntityType } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { ProjectService } from '@services/project.service';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DocumentFormComponent } from './document-form.component';

describe('DocumentFormComponent while viewing as someone else (#7869)', () => {
  const createProjectDocument = vi.fn(() => of({}));
  const createCommitteeDocument = vi.fn(() => of({}));

  async function submit(entityType: DocumentFormEntityType, impersonating = true) {
    TestBed.configureTestingModule({
      imports: [DocumentFormComponent],
      providers: [
        provideNoopAnimations(),
        { provide: DynamicDialogConfig, useValue: { data: { entityType, entityId: 'id-1', mode: 'folder' } } },
        { provide: DynamicDialogRef, useValue: { close: vi.fn() } },
        { provide: ProjectService, useValue: { createProjectDocument } },
        { provide: CommitteeService, useValue: { createCommitteeDocument } },
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: UserService, useValue: { impersonating: signal(impersonating) } },
      ],
    });
    const fixture = TestBed.createComponent(DocumentFormComponent);
    fixture.componentInstance.form.patchValue({ name: 'Charters' });
    fixture.detectChanges();
    fixture.componentInstance.onSubmit();
    fixture.detectChanges();
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    return {
      note: el.querySelector('[data-testid="document-form-impersonating"]'),
      submitButton: el.querySelector<HTMLButtonElement>('button[type="submit"]'),
    };
  }

  beforeEach(() => vi.clearAllMocks());

  it('says editing is unavailable, disables submit and writes no project document', async () => {
    const { note, submitButton } = await submit('project');

    expect(note?.textContent).toContain('Editing is not available while viewing as someone else');
    expect(submitButton?.disabled).toBe(true);
    expect(createProjectDocument).not.toHaveBeenCalled();
  });

  it('leaves group documents as they are', async () => {
    const { note } = await submit('committee');

    expect(note).toBeNull();
    expect(createCommitteeDocument).toHaveBeenCalledOnce();
  });

  it('shows no note when not viewing as someone else', async () => {
    const { note } = await submit('project', false);

    expect(note).toBeNull();
    expect(createProjectDocument).toHaveBeenCalledOnce();
  });
});
