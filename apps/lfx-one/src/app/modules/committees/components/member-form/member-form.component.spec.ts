// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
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

describe('MemberFormComponent data issues (ops#2098)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const committee = { uid: 'committee-1', enable_voting: true, business_email_required: false };
  const flagged = {
    uid: 'member-1',
    email: 'member@example.com',
    first_name: 'Existing',
    last_name: 'Member',
    data_issues: ['organization_missing', 'voting_status_missing'],
  };

  it('lists the member issues and marks the affected fields touched on open', () => {
    const { component } = setup({ isEditing: true, dataIssuesEnabled: true, member: flagged, committee });

    expect(component.dataIssues.map(({ issue }) => issue)).toEqual(['organization_missing', 'voting_status_missing']);
    expect(component.hasCompanyIssue).toBe(true);
    expect(component.form().get('organization')!.touched).toBe(true);
    expect(component.form().get('organization')!.hasError('required')).toBe(true);
    expect(component.form().get('voting_status')!.touched).toBe(true);
    expect(component.form().get('first_name')!.touched).toBe(false);
  });

  it('flags a saved company that is not a member company', () => {
    const { component } = setup({
      isEditing: true,
      dataIssuesEnabled: true,
      member: { ...flagged, organization: { name: 'Example Co', website: 'https://example.com' }, data_issues: ['organization_not_member'] },
      committee,
    });

    expect(component.companyNotMember()).toBe(true);
    expect(component.form().get('organization')!.touched).toBe(true);
    expect(component.form().get('voting_status')!.touched).toBe(false);

    component.form().get('organization')!.setValue('Another Co');
    expect(component.companyNotMember()).toBe(false);
  });

  it('shows nothing when committee-service reports no data_issues', () => {
    const { component } = setup({ isEditing: true, dataIssuesEnabled: true, member: { ...flagged, data_issues: undefined }, committee });

    expect(component.dataIssues).toEqual([]);
    expect(component.form().get('organization')!.touched).toBe(false);
  });

  it.each([undefined, false])('shows no issues, hints or touched fields when the flag is %s', (dataIssuesEnabled) => {
    const { component } = setup({ isEditing: true, dataIssuesEnabled, member: flagged, committee });

    expect(component.dataIssues).toEqual([]);
    expect(component.hasCompanyIssue).toBe(false);
    expect(component.companyNotMember()).toBe(false);
    expect(component.form().get('organization')!.touched).toBe(false);
    expect(component.form().get('voting_status')!.touched).toBe(false);
  });
});
