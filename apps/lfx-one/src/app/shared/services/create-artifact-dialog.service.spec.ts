// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { CreateArtifactDialogComponent } from '@components/create-artifact-dialog/create-artifact-dialog.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { describe, expect, it, vi } from 'vitest';

import { CreateArtifactDialogService } from './create-artifact-dialog.service';

describe('CreateArtifactDialogService', () => {
  const setup = () => {
    const open = vi.fn(() => ({}));
    TestBed.configureTestingModule({ providers: [{ provide: UiModalService, useValue: { open } }] });
    return { open, service: TestBed.inject(CreateArtifactDialogService) };
  };

  it('opens the dialog for a page CTA with its type, near the top of the window', () => {
    const { open, service } = setup();

    service.open('meeting');

    expect(open).toHaveBeenCalledWith(
      CreateArtifactDialogComponent,
      { data: { type: 'meeting' } },
      expect.objectContaining({ positionStrategy: expect.anything() })
    );
  });

  it('opens the dialog on the type step when no type is given', () => {
    const { open, service } = setup();

    service.open();

    expect(open).toHaveBeenCalledWith(CreateArtifactDialogComponent, { data: { type: undefined } }, expect.anything());
  });
});
