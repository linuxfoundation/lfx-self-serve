// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { OrgMembershipKeyContactPerson } from '@lfx-one/shared/interfaces';
import { OrgPeopleDirectoryStateService } from '@services/org-people-directory-state.service';
import { PersonDetailDrawerService } from '@services/person-detail-drawer.service';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { EditKeyContactModalComponent } from './edit-key-contact-modal.component';

const person: OrgMembershipKeyContactPerson = {
  personId: 'a0F000000000001AAA',
  firstName: 'Accounts',
  lastName: 'Desk',
  fullName: 'Accounts Desk',
  email: 'ap@acme.example',
  jobTitle: null,
  initials: 'AD',
  username: null,
};

function open(holder: OrgMembershipKeyContactPerson) {
  const drawer = { open: vi.fn() };
  const contact = { contactType: 'billing' as const, contactTypeLabel: 'Billing Contact', minContacts: 1, maxContacts: 1, people: [holder] };

  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } },
      { provide: DynamicDialogConfig, useValue: { data: { contact, editingPersonId: holder.personId, orgUid: 'org-uid-1' } } },
      { provide: DynamicDialogRef, useValue: { close: vi.fn() } },
      { provide: OrgPeopleDirectoryStateService, useValue: { getEmployees: () => of([]) } },
      { provide: PersonDetailDrawerService, useValue: drawer },
    ],
  });

  const component = TestBed.runInInjectionContext(() => new EditKeyContactModalComponent());
  return { component, drawer };
}

describe('EditKeyContactModalComponent person drawer', () => {
  it.each([
    ['sends the record id for a loaded contact', false, [person.personId]],
    ['sends no record id while the contact is awaiting the index', true, []],
  ])('%s', (_name, awaitingIndex, keyContactIds) => {
    const holder = { ...person, awaitingIndex };
    const { component, drawer } = open(holder);

    component['onCurrentPersonClick']();
    component['onPersonDetailsClick'](holder);

    expect(drawer.open).toHaveBeenCalledTimes(2);
    for (const [context] of drawer.open.mock.calls) {
      expect(context.keyContactIds).toEqual(keyContactIds);
    }
  });
});
