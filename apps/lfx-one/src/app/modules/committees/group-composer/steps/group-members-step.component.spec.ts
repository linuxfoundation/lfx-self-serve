// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ComposerGuestChip, StagedCommitteeMemberRequest } from '@lfx-one/shared/interfaces';
import { UserService } from '@services/user.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { DialogService } from 'primeng/dynamicdialog';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupMembersStepComponent } from './group-members-step.component';

// State only: the composer spec covers the rendered list.
@Component({ selector: 'lfx-test-group-members-step', template: '' })
class StateOnlyMembersStep extends GroupMembersStepComponent {
  public get state() {
    return { rows: this.rows(), canAddSelf: this.canAddSelf() };
  }
  public guests(chips: ComposerGuestChip[]): void {
    this.onGuestsAdd(chips);
  }
  public details(index: number): void {
    this.onAddManually(this.rows()[index]);
  }
  public importCsv(): void {
    this.onImport();
  }
}

describe('GroupMembersStepComponent', () => {
  let step: StateOnlyMembersStep;
  let dialogResult: unknown;
  let toast: ReturnType<typeof vi.fn>;

  const chip = (email: string, first = '', last = ''): ComposerGuestChip => ({
    kind: first ? 'person' : 'email',
    email,
    first_name: first,
    last_name: last,
    job_title: null,
    org_name: null,
    username: null,
    label: email,
    initials: '',
  });

  beforeEach(() => {
    toast = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: DialogService, useValue: { open: vi.fn(() => ({ onClose: of(dialogResult) })) } },
        { provide: UserService, useValue: { user: signal({ email: 'ada@acme.example', given_name: 'Ada', family_name: 'Lovelace' }) } },
        { provide: UiToastService, useValue: { show: toast } },
      ],
    });
    const fixture = TestBed.createComponent(StateOnlyMembersStep);
    fixture.componentRef.setInput('members', [
      { email: 'ada@acme.example', first_name: 'Ada', last_name: 'Lovelace', createOptions: { skipNotification: true }, isSelfAddition: true },
    ] satisfies StagedCommitteeMemberRequest[]);
    step = fixture.componentInstance;
  });

  it('adds people once, whatever the case of their address', () => {
    step.guests([chip('Ada@acme.example'), chip('grace@acme.example', 'Grace', 'Hopper'), chip('GRACE@acme.example')]);

    expect(step.members().map((member) => member.email)).toEqual(['ada@acme.example', 'grace@acme.example']);
    expect(step.state.canAddSelf).toBe(false);
  });

  it('asks for details when a pasted address has no name', () => {
    step.guests([chip('lin@acme.example')]);

    expect(step.state.rows[1]).toMatchObject({ needsDetails: true, missing: ['first and last name'] });
  });

  it('replaces a row with its completed details and keeps it silent for the creator', () => {
    dialogResult = { email: 'ada@acme.example', first_name: 'Ada', last_name: 'King', role: { name: 'Lead' } };

    step.details(0);

    expect(step.members()).toEqual([{ ...(dialogResult as object), createOptions: { skipNotification: true }, isSelfAddition: true }]);
  });

  it('adds the new rows from a CSV import and reports how many', () => {
    dialogResult = [{ email: 'ada@acme.example' }, { email: 'lin@acme.example', first_name: 'Lin', last_name: 'Ma' }];

    step.importCsv();

    expect(step.members().map((member) => member.email)).toEqual(['ada@acme.example', 'lin@acme.example']);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: '1 member imported' }));
  });
});
