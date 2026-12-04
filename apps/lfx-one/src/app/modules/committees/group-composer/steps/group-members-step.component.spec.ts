// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CommitteeMemberRole } from '@lfx-one/shared/enums';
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
  public addManually(): void {
    this.onAddManually();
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
  let open: ReturnType<typeof vi.fn>;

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
    open = vi.fn(() => ({ onClose: of(dialogResult) }));
    TestBed.configureTestingModule({
      providers: [
        { provide: DialogService, useValue: { open } },
        { provide: UserService, useValue: { user: signal({ email: 'ada@acme.example', given_name: 'Ada', family_name: 'Lovelace' }) } },
        { provide: UiToastService, useValue: { show: toast } },
      ],
    });
    const fixture = TestBed.createComponent(StateOnlyMembersStep);
    fixture.componentRef.setInput('members', [
      {
        email: 'ada@acme.example',
        first_name: 'Ada',
        last_name: 'Lovelace',
        role: { name: CommitteeMemberRole.CHAIR },
        createOptions: { skipNotification: true },
        isSelfAddition: true,
      },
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

  it('opens a staged row in edit mode with everything already set on it', () => {
    dialogResult = undefined;

    step.details(0);

    expect(open.mock.calls[0][1].data).toMatchObject({
      isEditing: true,
      wizardMode: true,
      member: { email: 'ada@acme.example', role: { name: 'Chair' } },
    });
  });

  it('keeps an imported row’s notification choice when its details are completed', () => {
    dialogResult = [{ email: 'lin@acme.example', first_name: 'Lin', last_name: 'Ma', createOptions: { skipNotification: true }, importSource: 'csv' }];
    step.importCsv();
    dialogResult = { email: 'lin@acme.example', first_name: 'Lin', last_name: 'Ma', organization: { name: 'Acme', website: 'https://acme.example' } };

    step.details(1);

    expect(step.members()[1]).toMatchObject({ organization: { name: 'Acme' }, createOptions: { skipNotification: true }, importSource: 'csv' });
  });

  it('drops the directory username when a row’s address changes', () => {
    step.guests([{ ...chip('grace@acme.example', 'Grace', 'Hopper'), username: 'ghopper' }]);
    dialogResult = { email: 'grace@acme.example', first_name: 'Grace', last_name: 'Hopper', job_title: 'Admiral' };
    step.details(1);
    expect(step.members()[1]).toMatchObject({ username: 'ghopper', job_title: 'Admiral' });

    dialogResult = { email: 'g.hopper@acme.example', first_name: 'Grace', last_name: 'Hopper' };
    step.details(1);

    expect(step.members()[1]).not.toHaveProperty('username');
  });

  it('ends the creator’s silence once their address changes', () => {
    dialogResult = { email: 'ada.k@acme.example', first_name: 'Ada', last_name: 'King' };

    step.details(0);

    expect(step.members()[0]).not.toHaveProperty('isSelfAddition');
    expect(step.members()[0]).not.toHaveProperty('createOptions');
  });

  it('keeps both rows when a manual add or an edit uses an address already listed', () => {
    step.guests([chip('grace@acme.example', 'Grace', 'Hopper')]);
    dialogResult = { email: 'GRACE@acme.example', first_name: 'G', last_name: 'H' };

    step.addManually();
    step.details(0);

    expect(step.members().map((member) => [member.email, member.first_name])).toEqual([
      ['ada@acme.example', 'Ada'],
      ['grace@acme.example', 'Grace'],
    ]);
    expect(toast).toHaveBeenCalledTimes(2);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Already on the list' }));
  });

  it('does nothing when the dialog can’t open', () => {
    open.mockReturnValue(null);

    expect(() => step.addManually()).not.toThrow();
  });

  it('adds the new rows from a CSV import and reports how many', () => {
    dialogResult = [{ email: 'ada@acme.example' }, { email: 'lin@acme.example', first_name: 'Lin', last_name: 'Ma' }];

    step.importCsv();

    expect(step.members().map((member) => member.email)).toEqual(['ada@acme.example', 'lin@acme.example']);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: '1 member imported' }));
  });
});
