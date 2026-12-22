// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { NO_COMPANY_ORGANIZATION, NO_COMPANY_ORGANIZATION_NAME } from '@lfx-one/shared/constants';
import { CommitteeMemberAppointedBy, CommitteeMemberRole, CommitteeMemberVotingStatus } from '@lfx-one/shared/enums';
import { CommitteeService } from '@services/committee.service';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MemberFormComponent } from './member-form.component';

/** Builds the form in wizard mode. Without custom dialog data it starts with a valid name and email. */
function setup(data?: Record<string, unknown>) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: DynamicDialogConfig, useValue: { data: data ?? { wizardMode: true } } },
      { provide: DynamicDialogRef, useValue: { close } },
      { provide: CommitteeService, useValue: {} },
      { provide: MessageService, useValue: { add: vi.fn() } },
    ],
  });
  const component = TestBed.runInInjectionContext(() => new MemberFormComponent());
  if (!data) {
    component.form().patchValue({ email: 'first.last@example.com', first_name: 'First', last_name: 'Last' });
  }
  return { component, close };
}

describe('MemberFormComponent required names', () => {
  afterEach(() => TestBed.resetTestingModule());

  it.each(['first_name', 'last_name'])('rejects whitespace-only %s rather than staging an invalid member', (field) => {
    const { component, close } = setup();
    component.form().get(field)!.setValue(' \t\u00a0');
    component.onSubmit();
    expect(component.form().get(field)!.invalid).toBe(true);
    expect(component.form().get(field)!.touched).toBe(true);
    expect(close).not.toHaveBeenCalled();
  });

  it('sends a notification by default', () => {
    const { component } = setup();
    expect(component.form().get('send_notification')!.value).toBe(true);
  });

  it('trims names before returning a staged member', () => {
    const { component, close } = setup();
    component.form().patchValue({ first_name: ' First ', last_name: ' Last ' });
    component.onSubmit();
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ first_name: 'First', last_name: 'Last', email: 'first.last@example.com' }));
  });
});

describe('MemberFormComponent prefill', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('starts an add with the prefilled email and names', () => {
    const { component } = setup({ wizardMode: true, prefill: { email: 'self@example.com', first_name: 'Self', last_name: 'User' } });
    expect(component.form().value).toEqual(expect.objectContaining({ email: 'self@example.com', first_name: 'Self', last_name: 'User' }));
  });

  it('keeps existing member details instead of the prefill when editing', () => {
    const { component } = setup({
      isEditing: true,
      wizardMode: true,
      member: { email: 'member@example.com', first_name: 'Existing', last_name: 'Member' },
      prefill: { email: 'self@example.com', first_name: 'Self', last_name: 'User' },
    });
    expect(component.form().value).toEqual(expect.objectContaining({ email: 'member@example.com', first_name: 'Existing', last_name: 'Member' }));
  });
});

describe('MemberFormComponent no company (#7730)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const committee = { uid: 'committee-1', business_email_required: true };
  const person = { email: 'first.last@example.com', first_name: 'First', last_name: 'Last' };

  it('blocks a blank company in a group that requires one, until Individual is checked', () => {
    const { component, close } = setup({ wizardMode: true, committee, prefill: person });
    component.onSubmit();
    expect(close).not.toHaveBeenCalled();

    component.form().get('no_company')!.setValue(true);
    component.onSubmit();
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ organization: NO_COMPANY_ORGANIZATION }));
  });

  it('ignores a company entered before the box was checked, and restores it when unchecked', () => {
    const { component, close } = setup({ wizardMode: true, committee, prefill: person });
    component.form().patchValue({ organization: 'Example Company', organization_url: 'https://company.example', no_company: true });
    component.onSubmit();
    expect(close).toHaveBeenLastCalledWith(expect.objectContaining({ organization: NO_COMPANY_ORGANIZATION }));

    component.form().get('no_company')!.setValue(false);
    component.onSubmit();
    expect(close).toHaveBeenLastCalledWith(
      expect.objectContaining({ organization: expect.objectContaining({ name: 'Example Company', website: 'https://company.example' }) })
    );
  });

  it('opens a stored no-company member with the box checked and the company fields blank', () => {
    const { component, close } = setup({
      isEditing: true,
      wizardMode: true,
      committee,
      member: { ...person, organization: { id: null, name: NO_COMPANY_ORGANIZATION_NAME, website: 'http://placeholder.example' } },
    });
    expect(component.form().getRawValue()).toEqual(expect.objectContaining({ no_company: true, organization: '', organization_url: '' }));
    component.onSubmit();
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ organization: NO_COMPANY_ORGANIZATION }));
  });

  it('requires a company once Appointed By is Membership Entitlement, and offers Individual again otherwise', () => {
    const { component, close } = setup({ wizardMode: true, committee: { uid: 'committee-1', enable_voting: true }, prefill: person });
    const form = component.form();
    form.patchValue({ role: CommitteeMemberRole.NONE, voting_status: CommitteeMemberVotingStatus.OBSERVER, no_company: true });
    form.get('appointed_by')!.setValue(CommitteeMemberAppointedBy.MEMBERSHIP_ENTITLEMENT);
    expect(form.get('no_company')!.value).toBe(false);
    component.onSubmit();
    expect(close).not.toHaveBeenCalled();

    form.get('appointed_by')!.setValue(CommitteeMemberAppointedBy.COMMUNITY);
    form.get('no_company')!.setValue(true);
    component.onSubmit();
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ organization: NO_COMPANY_ORGANIZATION }));
  });
});
