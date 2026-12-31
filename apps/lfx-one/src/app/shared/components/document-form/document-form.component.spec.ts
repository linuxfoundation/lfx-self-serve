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

describe('DocumentFormComponent while viewing as someone else', () => {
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
    return { el, submitButton: el.querySelector<HTMLButtonElement>('button[type="submit"]') };
  }

  beforeEach(() => vi.clearAllMocks());

  it('writes a project document and keeps submit enabled', async () => {
    const { el, submitButton } = await submit('project');

    expect(el.textContent).not.toContain('Editing is not available');
    expect(submitButton?.disabled).toBe(false);
    expect(createProjectDocument).toHaveBeenCalledOnce();
  });

  it('writes a group document', async () => {
    await submit('committee');

    expect(createCommitteeDocument).toHaveBeenCalledOnce();
  });
});
