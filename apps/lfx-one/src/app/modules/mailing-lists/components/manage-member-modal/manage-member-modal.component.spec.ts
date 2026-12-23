// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MAILING_LIST_STALE_WRITE_MESSAGE } from '@lfx-one/shared/constants';
import { MailingListMemberDeliveryMode, MailingListMemberModStatus, MailingListMemberType } from '@lfx-one/shared/enums';
import type { MailingListMember } from '@lfx-one/shared/interfaces';
import { MailingListService } from '@services/mailing-list.service';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ManageMemberModalComponent } from './manage-member-modal.component';

describe('ManageMemberModalComponent edit (If-Match)', () => {
  const ROW = {
    uid: 'member-1',
    first_name: 'Ada',
    last_name: 'Lovelace',
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    organization: 'Row Org',
    job_title: 'Row Title',
    delivery_mode: MailingListMemberDeliveryMode.NORMAL,
    mod_status: MailingListMemberModStatus.NONE,
    member_type: MailingListMemberType.DIRECT,
  } as MailingListMember;
  // Someone else changed these after the row the dialog opened from was loaded.
  const FRESH = { ...ROW, organization: 'Fresh Org', delivery_mode: MailingListMemberDeliveryMode.DIGEST } as MailingListMember;

  const getMemberForEdit = vi.fn();
  const updateMember = vi.fn();
  const messageAdd = vi.fn();
  const close = vi.fn();

  const create = (): ManageMemberModalComponent => {
    TestBed.configureTestingModule({
      providers: [
        { provide: MailingListService, useValue: { getMemberForEdit, updateMember } },
        { provide: MessageService, useValue: { add: messageAdd } },
        { provide: DynamicDialogRef, useValue: { close } },
        { provide: DynamicDialogConfig, useValue: { data: { mailingListId: 'list-1', mailingListName: 'List', member: ROW } } },
      ],
    });
    return TestBed.runInInjectionContext(() => new ManageMemberModalComponent());
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    getMemberForEdit.mockReset().mockReturnValue(of({ member: FRESH, etag: '0' }));
    updateMember.mockReset().mockReturnValue(of({}));
    messageAdd.mockReset();
    close.mockReset();
  });

  it('reads the member once for the edit', () => {
    create();

    expect(getMemberForEdit).toHaveBeenCalledWith('list-1', 'member-1');
  });

  it('brings untouched editable fields up to the fresh read, and sends its ETag, 0 included', () => {
    const component = create();

    component.onSubmit();

    expect(component.form.get('organization')?.value).toBe('Fresh Org');
    expect(updateMember).toHaveBeenCalledWith(
      'list-1',
      'member-1',
      expect.objectContaining({ organization: 'Fresh Org', delivery_mode: MailingListMemberDeliveryMode.DIGEST }),
      '0'
    );
  });

  it('keeps a field the user already edited when the fresh read arrives', () => {
    getMemberForEdit.mockReturnValue(of({ member: FRESH, etag: '0' }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: MailingListService,
          useValue: {
            getMemberForEdit: vi.fn(() => ({
              subscribe: () => undefined,
              pipe() {
                return this;
              },
            })),
            updateMember,
          },
        },
        { provide: MessageService, useValue: { add: messageAdd } },
        { provide: DynamicDialogRef, useValue: { close } },
        { provide: DynamicDialogConfig, useValue: { data: { mailingListId: 'list-1', mailingListName: 'List', member: ROW } } },
      ],
    });
    const component = TestBed.runInInjectionContext(() => new ManageMemberModalComponent());
    component.form.get('organization')?.setValue('Typed Org');
    component.form.get('organization')?.markAsDirty();

    (component as unknown as { refreshUntouchedFields: (m: MailingListMember) => void }).refreshUntouchedFields(FRESH);

    expect(component.form.get('organization')?.value).toBe('Typed Org');
  });

  it('shows the stale-record message on a 412', () => {
    updateMember.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 412 })));
    const component = create();

    component.onSubmit();

    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: MAILING_LIST_STALE_WRITE_MESSAGE }));
    expect(close).not.toHaveBeenCalled();
  });

  it('holds the save until the edit read settles, then sends its ETag', () => {
    const read = new Subject<{ member: MailingListMember; etag: string | null }>();
    getMemberForEdit.mockReturnValue(read);
    const component = create();

    component.onSubmit();

    expect((component as unknown as { editReadPending: () => boolean }).editReadPending()).toBe(true);
    expect(updateMember).not.toHaveBeenCalled();

    read.next({ member: FRESH, etag: '7' });
    read.complete();
    component.onSubmit();

    expect((component as unknown as { editReadPending: () => boolean }).editReadPending()).toBe(false);
    expect(updateMember).toHaveBeenCalledWith('list-1', 'member-1', expect.anything(), '7');
  });

  it('releases the save when the edit read fails', () => {
    getMemberForEdit.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    const component = create();

    expect((component as unknown as { editReadPending: () => boolean }).editReadPending()).toBe(false);
  });

  it('saves without If-Match when the edit read failed', () => {
    getMemberForEdit.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    const component = create();

    component.onSubmit();

    expect(updateMember).toHaveBeenCalledWith('list-1', 'member-1', expect.objectContaining({ organization: 'Row Org' }), null);
  });
});
