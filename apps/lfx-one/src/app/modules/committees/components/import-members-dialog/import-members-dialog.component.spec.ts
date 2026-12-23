// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// CSV member import dialog lifecycle (GH-3849), submitted in bulk chunks with pause and resume (GH-5111).
// Closing or destroying the view only hides it; the service-owned run continues and is reopened (#5731).
// All people, organizations and domains are synthetic.

import { HttpErrorResponse, HttpHeaders, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  MEMBER_IMPORT_BULK_CHUNK_SIZE,
  MEMBER_IMPORT_PASTE_MAX_CHARS,
  MEMBER_IMPORT_PASTE_MAX_EMAILS,
  MEMBER_NAME_LOOKUP_MAX_EMAILS,
} from '@lfx-one/shared/constants';
import {
  Committee,
  CommitteeInvite,
  CommitteeMember,
  CommitteeMemberBulkCreateResult,
  CommitteeMemberBulkCreateRowResult,
  CommitteeMemberNameLookupResponse,
  CreateCommitteeMemberRequest,
  MemberImportDialogData,
  MemberImportPastePrefill,
} from '@lfx-one/shared/interfaces';
import { CommitteeMemberImportService } from '@services/committee-member-import.service';
import { CommitteeService } from '@services/committee.service';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { Observable, of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ImportMembersDialogComponent } from './import-members-dialog.component';

const OPEN_GROUP = { uid: 'committee-1', name: 'Docs Working Group', enable_voting: false, business_email_required: false, writer: true } as Committee;
const VOTING_GROUP = { ...OPEN_GROUP, name: 'Governing Board', enable_voting: true } as Committee;

interface PendingBulk {
  members: CreateCommitteeMemberRequest[];
  options: { skipNotification?: boolean } | undefined;
  response: Subject<CommitteeMemberBulkCreateResult>;
}

function emails(count: number, start = 0): string {
  return Array.from({ length: count }, (_, i) => `person${start + i}@example.com`).join('\n');
}

describe('ImportMembersDialogComponent', () => {
  let fixture: ComponentFixture<ImportMembersDialogComponent>;
  let component: ImportMembersDialogComponent;
  let pending: PendingBulk[];
  let committeeService: {
    createCommitteeMember: ReturnType<typeof vi.fn>;
    bulkCreateCommitteeMembers: ReturnType<typeof vi.fn>;
    revokeCommitteeInvite: ReturnType<typeof vi.fn>;
    createCommitteeInvite: ReturnType<typeof vi.fn>;
    lookupMemberNames: ReturnType<typeof vi.fn>;
  };
  let revokeResponses: Subject<void>[];
  let dialogRef: { close: ReturnType<typeof vi.fn> };
  let user: WritableSignal<{ sub: string } | null>;

  async function setup(
    committee: Committee = OPEN_GROUP,
    existingMembers: Partial<CommitteeMember>[] = [],
    existingInvites: Partial<CommitteeInvite>[] = [],
    collectOnly = false,
    inputMode: 'csv' | 'paste' = 'csv',
    prefill?: MemberImportPastePrefill
  ) {
    pending = [];
    revokeResponses = [];
    committeeService = {
      createCommitteeMember: vi.fn(),
      bulkCreateCommitteeMembers: vi.fn(
        (_uid: string, members: CreateCommitteeMemberRequest[], options?: { skipNotification?: boolean }): Observable<CommitteeMemberBulkCreateResult> => {
          const response = new Subject<CommitteeMemberBulkCreateResult>();
          pending.push({ members, options, response });
          return response;
        }
      ),
      revokeCommitteeInvite: vi.fn((): Observable<void> => {
        const response = new Subject<void>();
        revokeResponses.push(response);
        return response;
      }),
      createCommitteeInvite: vi.fn(),
      lookupMemberNames: vi.fn(() => new Subject<CommitteeMemberNameLookupResponse>()),
    };
    dialogRef = { close: vi.fn() };
    user = signal<{ sub: string } | null>({ sub: 'synthetic-manager' });
    const data: MemberImportDialogData = {
      committee,
      existingMembers: existingMembers as CommitteeMember[],
      existingInvites: existingInvites as CommitteeInvite[],
      collectOnly,
      inputMode,
      ...(prefill && { paste: prefill }),
    };

    await TestBed.configureTestingModule({
      imports: [ImportMembersDialogComponent],
      providers: [
        provideNoopAnimations(),
        // p-fileUpload injects HttpClient; the dialog uses customUpload, so no request is ever sent.
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: DynamicDialogConfig, useValue: { data } },
        { provide: DynamicDialogRef, useValue: dialogRef },
        { provide: CommitteeService, useValue: committeeService },
        { provide: UserService, useValue: { user } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).compileComponents();
    await createDialog();
  }

  /** Opens another dialog instance on the same root injector, as reopening Import Members does. */
  async function createDialog(): Promise<void> {
    fixture = TestBed.createComponent(ImportMembersDialogComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  }

  /** Replaces the view with one that reattaches to the group's retained run, as the status surfaces do. */
  async function reattach(): Promise<void> {
    fixture.destroy();
    const config = TestBed.inject(DynamicDialogConfig);
    config.data = { ...config.data, attach: true };
    await createDialog();
  }

  async function upload(csv: BlobPart, name = 'members.csv'): Promise<void> {
    const file = new File([csv], name, { type: 'text/csv' });
    component.onFileSelect({ originalEvent: new Event('change'), files: [file], currentFiles: [file] });
    await vi.waitFor(() => expect(component.reading()).toBe(false));
    await fixture.whenStable();
  }

  /** Complete member fixtures for lifecycle tests that vary only the email column. */
  async function uploadMembers(addresses: string, name = 'members.csv'): Promise<void> {
    await upload(['email,first_name,last_name', ...addresses.split('\n').map((email) => `${email},First,Last`)].join('\n'), name);
  }

  /** Answers bulk call `call` with one result per row: added unless overridden by row index. */
  function respond(call: number, overrides: Record<number, Partial<CommitteeMemberBulkCreateRowResult>> = {}): void {
    const results = pending[call].members.map(
      (member, index): CommitteeMemberBulkCreateRowResult => ({
        index,
        email: member.email,
        status: 'added',
        retryable: false,
        member_uid: `member-${call}-${index}`,
        ...overrides[index],
      })
    );
    const count = (status: CommitteeMemberBulkCreateRowResult['status']): number => results.filter((result) => result.status === status).length;
    pending[call].response.next({ results, added: count('added'), skipped: count('skipped'), failed: count('failed') });
    pending[call].response.complete();
  }

  function failBulk(call: number, status: number, headers: Record<string, string> = {}): void {
    pending[call].response.error(new HttpErrorResponse({ status, headers: new HttpHeaders(headers), error: { message: `Upstream said ${status}.` } }));
  }

  function expectNothingWritten(): void {
    expect(committeeService.bulkCreateCommitteeMembers).not.toHaveBeenCalled();
    expect(committeeService.createCommitteeMember).not.toHaveBeenCalled();
  }

  function sentEmails(call: number): string[] {
    return pending[call].members.map((member) => member.email);
  }

  function query(testId: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function pillLabels(): string[] {
    return Array.from(fixture.nativeElement.querySelectorAll('[data-testid="import-members-status-filter"] button') as NodeListOf<HTMLElement>).map(
      (pill) => pill.textContent?.trim() ?? ''
    );
  }

  /** First-column (Row) values of the table rows currently shown. */
  function visibleRowNumbers(): string[] {
    return Array.from(fixture.nativeElement.querySelectorAll('[data-testid^="import-members-row-"]') as NodeListOf<HTMLElement>)
      .filter((row) => row.tagName === 'TR')
      .map((row) => row.querySelector('td')?.textContent?.trim() ?? '');
  }

  async function selectStatus(status: string): Promise<void> {
    query(`filter-pill-${status}`)?.click();
    await render();
  }

  /** Clicks Download invalid rows and captures the CSV that downloadCsv hands to the browser download APIs. */
  async function captureInvalidRowsDownload(): Promise<{ filename: string; rows: string[][]; csv: string }> {
    let blob: Blob | undefined;
    let filename: string | undefined;
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = ((captured: Blob) => {
      blob = captured;
      return 'blob:mock-url';
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = (() => undefined) as typeof URL.revokeObjectURL;
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      filename = this.download;
    });
    try {
      query('import-members-download-invalid-btn')?.querySelector('button')?.click();
    } finally {
      clickSpy.mockRestore();
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
    if (!blob || filename === undefined) {
      throw new Error('Download invalid rows did not trigger a download');
    }
    // Plain split is only for the comma-free download assertions; round-trip tests use raw CSV.
    const text = (await blob.text()).replace(new RegExp(String.fromCharCode(0xfeff)), '');
    return { filename, rows: text.split('\r\n').map((line) => line.split(',')), csv: text };
  }

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  describe('preview', () => {
    beforeEach(async () => setup(OPEN_GROUP, [{ email: 'Existing@Example.com' }]));

    it('shows the open-group guidance without voting columns', async () => {
      expect(query('import-members-guide-email')?.textContent).toContain('Required');
      expect(query('import-members-guide-first_name')?.textContent).toContain('Required');
      expect(query('import-members-guide-last_name')?.textContent).toContain('Required');
      expect(query('import-members-guide-voting_status')).toBeNull();
      expect(component.closeLabel()).toBe('Cancel');
    });

    it('previews valid, invalid and skipped rows without writing anything', async () => {
      await upload('email,first_name,last_name\nada@example.com,First,Last\nnot-an-email,First,Last\nexisting@example.com,,\nADA@example.com,,');
      await render();

      expect(component.phase()).toBe('preview');
      expect([component.readyCount(), component.invalidCount(), component.skippedCount()]).toEqual([1, 1, 2]);
      expect(query('import-members-row-issues-3')?.textContent).toContain('Email is not a valid address.');
      expect(query('import-members-row-4')?.textContent).toContain('Already a member of this group.');
      expect(query('import-members-row-5')?.textContent).toContain('Duplicate of row 2.');
      expect(query('import-members-status')?.textContent).toContain('1 ready, 1 invalid, 2 skipped.');
      expect(pillLabels()).toEqual(['All (4)', 'Ready (1)', 'Invalid (1)', 'Skipped (2)']);
      expect(query('import-members-invalid-help')?.textContent).toContain('1 invalid row will be skipped.');
      expect(query('import-members-download-invalid-btn')).not.toBeNull();
      expect((query('import-members-submit-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(false);
      expect(query('import-members-submit-btn')?.textContent).toContain('Add 1 member (skip 1 invalid)');
      expectNothingWritten();
    });

    it('blocks a quoted comma in a single email address without sending requests', async () => {
      await uploadMembers('"ada,grace@example.com"');
      await render();

      expect(component.invalidCount()).toBe(1);
      expect(component.canImport()).toBe(false);
      expect(query('import-members-row-issues-2')?.textContent).toContain('Email is not a valid address.');
      component.startImport();
      expectNothingWritten();
    });

    it('lets the user remove an invalid row, then import', async () => {
      await uploadMembers('ada@example.com\nnot-an-email');
      component.removeRow(3);
      await render();

      expect(component.canImport()).toBe(true);
      expect(query('import-members-row-3')).toBeNull();
      expect(query('import-members-remove-2')?.querySelector('button')?.getAttribute('aria-label')).toBe('Remove row 2');
    });

    it.each(['', 'not-a-url'])('promotes the next occurrence after removing the first, whose LinkedIn is "%s"', async (linkedin) => {
      await upload(
        [
          'email,first_name,last_name,linkedin_profile',
          `ada@example.com,First,Last,${linkedin}`,
          'ADA@example.com,Survivor,Last,https://www.linkedin.com/in/example-person',
          'existing@example.com,,,',
          'EXISTING@example.com,,,',
          'ada@example.com,Later,Last,',
        ].join('\n')
      );
      await render();
      expect(component.rows()[0].status).toBe(linkedin ? 'invalid' : 'ready');
      expect(component.rows()[1].status).toBe('skipped');

      query('import-members-remove-2')?.querySelector('button')?.click();
      await render();

      expect(component.rows().map((row) => [row.rowNumber, row.status])).toEqual([
        [3, 'ready'],
        [4, 'skipped'],
        [5, 'skipped'],
        [6, 'skipped'],
      ]);
      expect(component.rows()[1].reason).toBe('Already a member of this group.');
      expect(component.rows()[2].reason).toBe('Already a member of this group.');
      expect(component.rows()[3].reason).toBe('Duplicate of row 3.');
      expect(component.canImport()).toBe(true);
      expect(query('import-members-row-2')).toBeNull();

      query('import-members-submit-btn')?.querySelector('button')?.click();
      expect(pending).toHaveLength(1);
      expect(pending[0].members).toEqual([
        {
          email: 'ada@example.com',
          first_name: 'Survivor',
          last_name: 'Last',
          linkedin_profile: 'https://www.linkedin.com/in/example-person',
        },
      ]);
      respond(0);
      await render();
      expect(component.addedCount()).toBe(1);
      expect(component.skippedCount()).toBe(3);
    });

    it('blocks malformed organization websites in preview without sending a create request', async () => {
      await upload('email,first_name,last_name,organization_name,organization_website\nada@example.com,First,Last,Example Org,https:org.example');
      await render();

      expect(component.invalidCount()).toBe(1);
      expect(component.canImport()).toBe(false);
      expect(query('import-members-row-issues-2')?.textContent).toContain('Company website must be a full https:// address.');
      component.startImport();
      expectNothingWritten();
    });

    it('recovers from a rejected file when a corrected file is chosen', async () => {
      await upload('Email,email\nada@example.com,ada@example.com');
      await render();
      expect(component.phase()).toBe('select');
      expect(query('import-members-file-errors')?.textContent).toContain('The column "email" appears more than once.');

      await uploadMembers('ada@example.com', 'fixed.csv');
      await render();
      expect(component.fileErrors()).toEqual([]);
      expect(component.phase()).toBe('preview');
      expect(component.fileName()).toBe('fixed.csv');
    });

    it('rejects a non-CSV file before previewing', async () => {
      await uploadMembers('ada@example.com', 'members.xlsx');
      expect(component.rows()).toEqual([]);
      expect(component.fileErrors()[0]).toContain('Choose a .csv file');
    });

    it('previews flexible headers and values, listing ignored columns in a notice', async () => {
      await upload('Email,First Name,Last Name,Notes,Role\nada@example.com,Ada,Lovelace,met at summit,chair');
      await render();

      expect(component.phase()).toBe('preview');
      expect(component.fileErrors()).toEqual([]);
      expect(component.readyCount()).toBe(1);
      expect(component.rows()[0].cells).toEqual({ email: 'ada@example.com', first_name: 'Ada', last_name: 'Lovelace', role: 'Chair' });
      expect(query('import-members-row-2')?.textContent).toContain('Chair');
      const notices = query('import-members-file-notices');
      expect(notices?.getAttribute('role')).toBeNull();
      expect(notices?.textContent).toContain("Ignored columns: Notes. The import doesn't use them.");
      expect(query('import-members-status')?.getAttribute('aria-live')).toBe('polite');
      expect(query('import-members-status')?.textContent).toContain("1 ready, 0 invalid, 0 skipped. Ignored columns: Notes. The import doesn't use them.");
      expect(notices?.textContent).not.toContain('UTF-8');
    });

    it('reads a non-UTF-8 file as Windows-1252 and says so in the preview', async () => {
      await upload(new Uint8Array([...new TextEncoder().encode('email,last_name,first_name\nada@example.com,Last,Jos'), 0xe9]));
      await render();

      expect(component.phase()).toBe('preview');
      expect(component.rows()[0].cells.first_name).toBe('José');
      expect(query('import-members-row-2')?.textContent).toContain('José');
      expect(component.fileNotices()).toEqual([
        "This file wasn't saved as UTF-8, so it was read as Windows (Western European) text. Check that names with accents look right before adding.",
      ]);
      expect(query('import-members-file-notices')?.textContent).toContain('read as Windows (Western European) text');
      expect(query('import-members-status')?.textContent).toContain(component.fileNotices()[0]);
    });

    it('clears file notices when a different file is chosen', async () => {
      await upload(new Uint8Array([...new TextEncoder().encode('email,first_name,last_name,notes\nada@example.com,First,Last,Jos'), 0xe9]));
      await render();
      expect(component.fileNotices()).toHaveLength(2);

      await uploadMembers('grace@example.com', 'clean.csv');
      await render();
      expect(component.phase()).toBe('preview');
      expect(component.fileNotices()).toEqual([]);
      expect(query('import-members-file-notices')).toBeNull();
      expect(query('import-members-status')?.textContent?.trim()).toBe('1 ready, 0 invalid, 0 skipped.');
    });

    it('rejects a file over the size limit without reading it', async () => {
      const file = new File(['x'], 'big.csv', { type: 'text/csv' });
      Object.defineProperty(file, 'size', { value: 5 * 1024 * 1024 + 1 });
      const read = vi.spyOn(file, 'arrayBuffer');
      component.onFileSelect({ originalEvent: new Event('change'), files: [file], currentFiles: [file] });

      expect(read).not.toHaveBeenCalled();
      expect(component.fileErrors()[0]).toContain('larger than 5 MB');
    });

    it('sends nothing when every row is skipped', async () => {
      await upload('email,first_name,last_name\nexisting@example.com,,\nEXISTING@example.com,,');
      await render();

      expect(component.canImport()).toBe(false);
      expect(query('import-members-nothing-help')).not.toBeNull();
      component.startImport();
      expectNothingWritten();
    });

    it('returns zero counts when the preview is cancelled', async () => {
      await uploadMembers('ada@example.com');
      component.close();
      expect(dialogRef.close).toHaveBeenCalledWith();
      expectNothingWritten();
    });
  });

  describe('wizard collection', () => {
    it('explains both wizard save actions before upload and in the preview', async () => {
      await setup(OPEN_GROUP, [], [], true);
      expect(component.phase()).toBe('select');
      expect(query('import-members-guidance')?.textContent).toContain('Done (when creating) or Update Group (when editing)');

      await uploadMembers('ada@example.com');
      await render();
      expect(query('import-members-summary')?.textContent?.replace(/\s+/g, ' ')).toContain(
        'Confirm to add them to the form, then select Done (when creating) or Update Group (when editing) to save.'
      );
      expectNothingWritten();
    });

    it('returns only ready requests without writing members or revoking invitations', async () => {
      await setup(OPEN_GROUP, [{ email: 'existing@example.com' }], [{ uid: 'invite-1', invitee_email: 'ada@example.com', status: 'pending' }], true);
      await upload('email,first_name,last_name\nada@example.com,First,Last\nexisting@example.com,,\nADA@example.com,,');
      await render();

      expect(query('import-members-guidance')?.textContent).toContain('Done (when creating) or Update Group (when editing)');
      expect(query('import-members-send-notification')).not.toBeNull();
      expect(component.form.controls.send_notification.value).toBe(false);
      expect(query('import-members-submit-btn')?.textContent).toContain('Import 1 member');
      query('import-members-submit-btn')?.querySelector('button')?.click();

      expect(dialogRef.close).toHaveBeenCalledExactlyOnceWith([
        {
          email: 'ada@example.com',
          first_name: 'First',
          last_name: 'Last',
          createOptions: { skipNotification: true },
          pendingInviteUids: ['invite-1'],
          importSource: 'csv',
        },
      ]);
      expectNothingWritten();
      expect(committeeService.revokeCommitteeInvite).not.toHaveBeenCalled();
      expect(committeeService.createCommitteeInvite).not.toHaveBeenCalled();
      expect(TestBed.inject(CommitteeMemberImportService).getRun(OPEN_GROUP.uid)).toBeUndefined();
    });

    it.each([false, true])('collects notification opt-in %s and only matching pending invitation IDs without writes', async (notify) => {
      await setup(
        OPEN_GROUP,
        [],
        [
          { uid: 'invite-1', invitee_email: ' ADA@EXAMPLE.COM ', status: 'pending' },
          { uid: 'invite-2', invitee_email: 'ada@example.com', status: 'pending' },
          { uid: 'revoked', invitee_email: 'ada@example.com', status: 'revoked' },
          { uid: 'other', invitee_email: 'other@example.com', status: 'pending' },
        ],
        true
      );
      await uploadMembers('ada@example.com');
      if (notify) {
        query('import-members-send-notification')?.querySelector('input')?.click();
      }
      component.startImport();
      expect(dialogRef.close).toHaveBeenCalledExactlyOnceWith([
        {
          email: 'ada@example.com',
          first_name: 'First',
          last_name: 'Last',
          createOptions: { skipNotification: !notify },
          pendingInviteUids: ['invite-1', 'invite-2'],
          importSource: 'csv',
        },
      ]);
      expectNothingWritten();
      expect(committeeService.revokeCommitteeInvite).not.toHaveBeenCalled();
    });

    it('returns no members when the collected preview is cancelled', async () => {
      await setup(OPEN_GROUP, [], [], true);
      await uploadMembers('ada@example.com');
      component.close();
      expect(dialogRef.close).toHaveBeenCalledExactlyOnceWith();
      expectNothingWritten();
    });

    it('collects only ready rows and skips invalid ones', async () => {
      await setup(VOTING_GROUP, [], [], true);
      await upload(
        [
          'email,first_name,last_name,organization_name,organization_website,role,voting_status',
          'ada@example.com,First,Last,Example Org,https://org.example,None,Invalid',
          'grace@example.com,First,Last,Example Org,https://org.example,None,Observer',
        ].join('\n')
      );
      await render();
      expect(component.invalidCount()).toBe(1);
      expect(query('import-members-submit-btn')?.textContent).toContain('Import 1 member (skip 1 invalid)');

      query('import-members-submit-btn')?.querySelector('button')?.click();
      expect(dialogRef.close).toHaveBeenCalledExactlyOnceWith([
        {
          email: 'grace@example.com',
          first_name: 'First',
          last_name: 'Last',
          organization: { id: null, name: 'Example Org', website: 'https://org.example' },
          role: { name: 'None' },
          voting: { status: 'Observer' },
          createOptions: { skipNotification: true },
          pendingInviteUids: [],
          importSource: 'csv',
        },
      ]);
      expectNothingWritten();
    });

    it('keeps the import disabled when every row is invalid but still offers the invalid rows', async () => {
      await setup(OPEN_GROUP, [], [], true);
      await uploadMembers('not-an-email\nalso-bad');
      await render();
      expect(component.canImport()).toBe(false);
      expect((query('import-members-submit-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
      expect(query('import-members-submit-btn')?.textContent).toContain('Import 0 members (skip 2 invalid)');
      expect(query('import-members-download-invalid-btn')).not.toBeNull();
      component.startImport();
      expect(dialogRef.close).not.toHaveBeenCalled();
    });

    it('collects 100 voting-group members with their organizations, roles and voting statuses', async () => {
      await setup(VOTING_GROUP, [], [], true);
      const rows = Array.from({ length: 100 }, (_, i) => `person${i}@example.com,First,Last,Example Org,https://org.example,LF Staff,Observer`);
      await upload(['email,first_name,last_name,organization_name,organization_website,role,voting_status', ...rows].join('\n'));
      expect(component.readyCount()).toBe(100);
      component.startImport();
      const collected = dialogRef.close.mock.calls[0][0] as CreateCommitteeMemberRequest[];
      expect(collected).toHaveLength(100);
      expect(collected[99]).toEqual({
        email: 'person99@example.com',
        first_name: 'First',
        last_name: 'Last',
        organization: { id: null, name: 'Example Org', website: 'https://org.example' },
        role: { name: 'LF Staff' },
        voting: { status: 'Observer' },
        createOptions: { skipNotification: true },
        pendingInviteUids: [],
        importSource: 'csv',
      });
      expectNothingWritten();
    });
  });

  describe('skipping, downloading and filtering invalid rows', () => {
    beforeEach(async () => setup());

    it('imports named rows while retaining blank-name rows for correction and re-import', async () => {
      await upload('email,first_name,last_name\nready@example.com, First , Last \nmissing-first@example.com, \t ,Last\nmissing-last@example.com,First,');
      await render();
      expect([component.readyCount(), component.invalidCount()]).toEqual([1, 2]);
      expect(query('import-members-row-issues-3')?.textContent).toContain('First name is required.');
      expect(query('import-members-row-issues-4')?.textContent).toContain('Last name is required.');

      component.startImport();
      expect(pending[0].members).toEqual([{ email: 'ready@example.com', first_name: 'First', last_name: 'Last' }]);
      respond(0);
      await render();
      expect(component.rows().map((row) => row.status)).toEqual(['added', 'invalid', 'invalid']);
      const { csv } = await captureInvalidRowsDownload();
      expect(csv).toContain('First name is required.');
      expect(csv).toContain('Last name is required.');
      const corrected = csv
        .replace('missing-first@example.com,,Last,', 'missing-first@example.com,First,Last,')
        .replace('missing-last@example.com,First,,', 'missing-last@example.com,First,Last,');
      component.close();
      TestBed.inject(CommitteeMemberImportService).dismiss(OPEN_GROUP.uid);
      fixture.destroy();
      await createDialog();
      await upload(corrected, 'corrected-names.csv');
      expect([component.readyCount(), component.invalidCount()]).toEqual([2, 0]);
      component.startImport();
      expect(sentEmails(1)).toEqual(['missing-first@example.com', 'missing-last@example.com']);
      expect(pending[1].members.every((member) => member.first_name === 'First' && member.last_name === 'Last')).toBe(true);
      respond(1);
      expect(component.addedCount()).toBe(2);
    });

    it('sends only ready rows and keeps the invalid rows listed and downloadable in the results', async () => {
      await uploadMembers('ada@example.com\nnot-an-email\ngrace@example.com');
      await render();
      query('import-members-submit-btn')?.querySelector('button')?.click();

      expect(pending).toHaveLength(1);
      expect(sentEmails(0)).toEqual(['ada@example.com', 'grace@example.com']);
      respond(0);
      await render();

      expect(component.phase()).toBe('results');
      expect(component.rows().map((row) => row.status)).toEqual(['added', 'invalid', 'added']);
      expect(query('import-members-row-3')).not.toBeNull();
      expect(pillLabels()).toEqual(['All (3)', 'Invalid (1)', 'Added (2)']);
      expect(query('import-members-download-invalid-btn')).not.toBeNull();
      expect(component.canRetry()).toBe(false);
    });

    it('downloads only the invalid rows with their values as written and an errors column', async () => {
      await upload('email,first_name,last_name\nada@example.com,First,Last\nnot-an-email,First,Last\n,=Formula,Last\nexisting@example.com,First,Last');
      await render();

      const { filename, rows } = await captureInvalidRowsDownload();
      expect(filename).toBe('member-import-invalid-rows.csv');
      const [header, ...records] = rows;
      expect(header[0]).toBe('email');
      expect(header.at(-1)).toBe('errors');
      expect(records).toHaveLength(2);
      expect(records.map((record) => record[header.indexOf('email')])).toEqual(['not-an-email', '']);
      expect(records[0][header.indexOf('errors')]).toBe('Email is not a valid address.');
      // Recovery text is spreadsheet-inert and reversible, without an identity-changing apostrophe.
      expect(records[1][header.indexOf('first_name')]).toBe('lfx-text:=Formula');
      expect(records[1][header.indexOf('lfx_import_encoding')]).toBe('text-v1');
      expect(records[1][header.indexOf('errors')]).toBe('Email is required.');
    });

    it('re-uploads corrected downloaded rows with metadata and submits the exact recovered identities', async () => {
      await upload(
        "email,first_name,last_name,role\nready@example.com,First,Last,Chair\n+person@example.com,First,Last,unsupported\n'+literal@example.com,First,Last,unsupported\nbad,First,Last,Chair"
      );
      await render();
      expect(component.invalidCount()).toBe(3);
      const { csv } = await captureInvalidRowsDownload();
      expect(csv).toContain('lfx_import_encoding');
      expect(csv).toContain('lfx-text:+person@example.com');
      expectNothingWritten();
      const corrected = csv.replaceAll(',unsupported,', ',Chair,').replace('bad,', 'fixed@example.com,');
      await upload(corrected, 'corrected-download.csv');
      expect(component.fileErrors()).toEqual([]);
      expect(component.readyCount()).toBe(3);
      expect(component.invalidCount()).toBe(0);
      expect(component.rows().map((row) => row.payload?.email)).toEqual(['+person@example.com', "'+literal@example.com", 'fixed@example.com']);
      expect(component.rows().every((row) => !('errors' in row.cells) && !('lfx_import_encoding' in row.cells))).toBe(true);
      query('import-members-submit-btn')?.querySelector('button')?.click();
      expect(sentEmails(0)).toEqual(['+person@example.com', "'+literal@example.com", 'fixed@example.com']);
      respond(0);
      await render();
      expect(component.addedCount()).toBe(3);
    });

    it('hides the download when no row is invalid', async () => {
      await uploadMembers('ada@example.com');
      await render();
      expect(query('import-members-download-invalid-btn')).toBeNull();
      expect(pillLabels()).toEqual(['All (1)', 'Ready (1)']);
    });

    it('filters the preview by status and returns to all rows', async () => {
      await uploadMembers('ada@example.com\nnot-an-email\nada@example.com\ngrace@example.com');
      await render();
      expect(visibleRowNumbers()).toEqual(['2', '3', '4', '5']);

      await selectStatus('invalid');
      expect(component.activeStatusFilter()).toBe('invalid');
      expect(query('filter-pill-invalid')?.getAttribute('aria-pressed')).toBe('true');
      expect(visibleRowNumbers()).toEqual(['3']);

      await selectStatus('skipped');
      expect(visibleRowNumbers()).toEqual(['4']);

      await selectStatus('ready');
      expect(visibleRowNumbers()).toEqual(['2', '5']);

      await selectStatus('all');
      expect(visibleRowNumbers()).toEqual(['2', '3', '4', '5']);
    });

    it('filters the results by status', async () => {
      await uploadMembers('ada@example.com\nnot-an-email\ngrace@example.com');
      component.startImport();
      respond(0, { 1: { status: 'failed', retryable: false, reason: 'invalid' } });
      await render();

      expect(pillLabels()).toEqual(['All (3)', 'Invalid (1)', 'Added (1)', 'Failed (1)']);
      await selectStatus('failed');
      expect(visibleRowNumbers()).toEqual(['4']);
      await selectStatus('added');
      expect(visibleRowNumbers()).toEqual(['2']);
    });

    it('falls back to all rows when the filtered status disappears', async () => {
      await uploadMembers('ada@example.com\nnot-an-email\ngrace@example.com');
      await render();

      await selectStatus('invalid');
      query('import-members-remove-3')?.querySelector('button')?.click();
      await render();
      expect(component.activeStatusFilter()).toBe('all');
      expect(query('filter-pill-invalid')).toBeNull();
      expect(query('filter-pill-all')?.getAttribute('aria-pressed')).toBe('true');
      expect(visibleRowNumbers()).toEqual(['2', '4']);

      await selectStatus('ready');
      expect(visibleRowNumbers()).toEqual(['2', '4']);
      component.startImport();
      await render();
      expect(component.phase()).toBe('importing');
      expect(component.activeStatusFilter()).toBe('all');
      expect(visibleRowNumbers()).toEqual(['2', '4']);
    });

    it('keeps All selected when a vanished status returns during automatic recovery', async () => {
      await uploadMembers('ada@example.com');
      vi.useFakeTimers();
      component.startImport();
      failBulk(0, 429, { 'Retry-After': '1' });
      fixture.detectChanges();

      query('filter-pill-waiting')?.click();
      fixture.detectChanges();
      expect(component.activeStatusFilter()).toBe('waiting');

      vi.advanceTimersByTime(1_000);
      fixture.detectChanges();
      expect(pending).toHaveLength(2);
      expect(component.activeStatusFilter()).toBe('all');
      expect(query('filter-pill-all')?.getAttribute('aria-pressed')).toBe('true');

      failBulk(1, 429, { 'Retry-After': '1' });
      fixture.detectChanges();
      expect(component.waitingCount()).toBe(1);
      expect(component.activeStatusFilter()).toBe('all');
      expect(query('filter-pill-all')?.getAttribute('aria-pressed')).toBe('true');
      expect(query('filter-pill-waiting')?.getAttribute('aria-pressed')).toBe('false');
    });

    it('returns to page 1 when the filter changes', async () => {
      const invalid = Array.from({ length: 12 }, (_, i) => `bad-${i}`).join('\n');
      await uploadMembers(`${emails(13)}\n${invalid}`);
      await render();
      expect(visibleRowNumbers()).toHaveLength(10);

      (fixture.nativeElement.querySelector('.p-paginator-next') as HTMLButtonElement).click();
      await render();
      expect(component.tableFirst()).toBe(10);
      expect(visibleRowNumbers()[0]).toBe('12');

      await selectStatus('invalid');
      expect(component.tableFirst()).toBe(0);
      expect(visibleRowNumbers()).toHaveLength(10);
      expect(visibleRowNumbers()[0]).toBe('15');
    });

    it.each([470, 20])('keeps live filtered page %i within bounds while preserving valid pages', async (first) => {
      await uploadMembers(emails(500));
      component.startImport();
      await render();
      expect(pending).toHaveLength(1);
      await selectStatus('not_submitted');
      expect(component.filteredRowViews()).toHaveLength(475);
      if (first === 470) {
        (fixture.nativeElement.querySelector('.p-paginator-last') as HTMLButtonElement).click();
      } else {
        (fixture.nativeElement.querySelector('.p-paginator-next') as HTMLButtonElement).click();
        await render();
        (fixture.nativeElement.querySelector('.p-paginator-next') as HTMLButtonElement).click();
      }
      await render();
      expect(component.tableFirst()).toBe(first);
      expect(visibleRowNumbers()).toHaveLength(first === 470 ? 5 : 10);

      respond(0);
      await render();
      expect(pending).toHaveLength(2);
      expect(component.activeStatusFilter()).toBe('not_submitted');
      expect(component.filteredRowViews()).toHaveLength(450);
      expect(query('filter-pill-not_submitted')?.textContent).toContain('Not yet submitted (450)');
      expect(component.tableFirst()).toBe(first === 470 ? 440 : 20);
      expect(visibleRowNumbers()).toHaveLength(10);
      expect(visibleRowNumbers()[0]).toBe(first === 470 ? '492' : '72');
    });

    it('resets the filter when another file is chosen', async () => {
      await uploadMembers('ada@example.com\nnot-an-email');
      await render();
      await selectStatus('invalid');

      await uploadMembers('grace@example.com\nnot-an-email', 'next.csv');
      await render();
      expect(component.statusFilter()).toBe('all');
      expect(visibleRowNumbers()).toEqual(['2', '3']);
    });
  });

  describe('import', () => {
    beforeEach(async () => setup());

    it('sends rows in sequential chunks with the native payload and notifications off by default', async () => {
      expect(MEMBER_IMPORT_BULK_CHUNK_SIZE).toBe(25);
      await uploadMembers(emails(30));
      component.startImport();

      expect(component.phase()).toBe('importing');
      expect(pending).toHaveLength(1);
      expect(pending[0].members).toHaveLength(25);
      expect(pending[0].members[0]).toEqual({ email: 'person0@example.com', first_name: 'First', last_name: 'Last' });
      expect(pending[0].options).toEqual({ skipNotification: true });
      expect(component.rows().map((row) => row.status)).toEqual([...Array(25).fill('importing'), ...Array(5).fill('not_submitted')]);

      respond(0);
      expect(pending).toHaveLength(2);
      expect(sentEmails(1)).toEqual(emails(5, 25).split('\n'));

      respond(1);
      await render();
      expect(component.phase()).toBe('results');
      expect(component.addedCount()).toBe(30);
      component.close();
      expect(dialogRef.close).toHaveBeenCalledWith();
    });

    it('shows an inline spinner and only confirmed processed rows until results arrive', async () => {
      await uploadMembers(emails(30));
      expect(query('import-members-progress')).toBeNull();
      vi.useFakeTimers();
      component.startImport();
      await render();

      expect(query('import-members-spinner')?.getAttribute('aria-hidden')).toBe('true');
      expect(query('import-members-progress')?.textContent).toContain('Importing members…');
      expect(query('import-members-processed-count')?.textContent?.trim()).toBe('0 of 30 processed');
      expect(fixture.nativeElement.querySelector('[role="progressbar"]')).toBeNull();
      expect(component.statusMessage()).toBe('Importing members: 0 of 30 processed.');

      vi.advanceTimersByTime(60_000);
      await render();
      expect(query('import-members-processed-count')?.textContent?.trim()).toBe('0 of 30 processed');
      expect(component.addedCount()).toBe(0);
      expect(component.rows()[0].status).toBe('importing');

      respond(0, {
        0: { status: 'failed', reason: 'invalid' },
        1: { status: 'skipped', reason: 'already_member' },
      });
      await render();
      expect(query('import-members-processed-count')?.textContent?.trim()).toBe('25 of 30 processed');
      expect(component.addedCount()).toBe(23);
      expect(component.failedCount()).toBe(1);
      expect(component.skippedCount()).toBe(1);
      expect(component.statusMessage()).toBe('Importing members: 25 of 30 processed.');
      expect(query('import-members-spinner')).not.toBeNull();

      respond(1);
      await render();
      expect(component.phase()).toBe('results');
      expect(component.batchSettled()).toBe(30);
      expect(query('import-members-progress')).toBeNull();
      expect(query('import-members-spinner')).toBeNull();
    });

    it.each([429, 503])('keeps the importing spinner and confirmed count through automatic recovery from HTTP %i', async (status) => {
      await uploadMembers(emails(30));
      vi.useFakeTimers();
      component.startImport();
      respond(0);
      failBulk(1, status, { 'Retry-After': '30' });
      await render();

      expect(component.paused()).toBe(true);
      expect(query('import-members-spinner')?.getAttribute('aria-hidden')).toBe('true');
      expect(query('import-members-paused-icon')).toBeNull();
      expect(query('import-members-progress')?.textContent).toContain('Importing members…');
      expect(query('import-members-processed-count')?.textContent?.trim()).toBe('25 of 30 processed');
      expect(query('import-members-waiting-notice')?.textContent).toBe("Waiting for the service. We'll retry automatically.");
      expect(component.statusMessage()).toBe('Importing members: 25 of 30 processed.');
      expect(query('filter-pill-waiting')?.textContent).toContain('Pending (5)');
      expect(
        component
          .rowViews()
          .filter((view) => view.row.status === 'waiting')
          .every((view) => view.statusSeverity === 'secondary')
      ).toBe(true);
      await selectStatus('waiting');
      expect(query('import-members-row-status-27')?.textContent).toBe('Pending');
      expect(query('import-members-table')?.textContent).not.toContain('resume automatically');
      expect(query('import-members-table')?.textContent).not.toContain('outcome is unknown');
      expect((query('import-members-stop-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(false);
      expect(query('import-members-submitting-btn')).not.toBeNull();

      vi.advanceTimersByTime(status === 429 ? 29_999 : 14_999);
      await render();
      expect(pending).toHaveLength(2);
      expect(query('import-members-spinner')).not.toBeNull();
      expect(query('import-members-processed-count')?.textContent?.trim()).toBe('25 of 30 processed');
      expect(query('import-members-waiting-notice')?.textContent).toBe("Waiting for the service. We'll retry automatically.");

      vi.advanceTimersByTime(1);
      await render();
      expect(component.paused()).toBe(false);
      expect(query('import-members-waiting-notice')).toBeNull();
      expect(query('import-members-spinner')).not.toBeNull();
      expect(query('import-members-progress')?.textContent).toContain('Importing members…');
      expect(query('import-members-processed-count')?.textContent?.trim()).toBe('25 of 30 processed');

      respond(2);
      await render();
      expect(component.phase()).toBe('results');
      expect(query('import-members-progress')).toBeNull();
      expect(query('import-members-waiting-notice')).toBeNull();
    });

    it('sends notification emails when the user opts in', async () => {
      await uploadMembers('ada@example.com');
      component.form.controls.send_notification.setValue(true);
      component.startImport();
      expect(pending[0].options).toEqual({ skipNotification: false });
    });

    it('blocks closing, re-upload and removal while rows are in flight', async () => {
      await uploadMembers('ada@example.com\ngrace@example.com');
      component.startImport();
      await render();

      component.close();
      component.removeRow(2);
      expect(dialogRef.close).not.toHaveBeenCalled();
      expect(component.stopReason()).toBeNull();
      expect(component.rows()).toHaveLength(2);
      expect(component.canChooseFile()).toBe(false);
      expect(component.form.controls.send_notification.disabled).toBe(true);
      // Only hiding is offered while rows are in flight; it never cancels them.
      expect(query('import-members-close-btn')).toBeNull();
      expect(query('import-members-background-btn')).not.toBeNull();
    });

    it('stops after the in-flight batch and leaves later rows unsent for Retry', async () => {
      await uploadMembers(emails(60));
      component.startImport();
      await render();

      const stopButton = query('import-members-stop-btn')?.querySelector('button') as HTMLButtonElement;
      expect(stopButton.textContent).toContain('Stop import');
      expect(stopButton.disabled).toBe(false);
      expect(query('import-members-submitting-btn')).not.toBeNull();
      stopButton.click();
      await render();

      expect(component.stopping()).toBe(true);
      expect(component.phase()).toBe('importing');
      expect(component.statusMessage()).toBe('Stopping after the current batch: 0 of 60 processed.');
      expect(query('import-members-progress')?.textContent).toContain('Stopping after the current batch…');
      expect(query('import-members-processed-count')?.textContent?.trim()).toBe('0 of 60 processed');
      expect(query('import-members-spinner')).not.toBeNull();
      expect(query('import-members-stopping-notice')?.textContent).toContain('Rows after this batch will not be sent.');
      expect(query('import-members-stop-reason')).toBeNull();
      const stoppingButton = query('import-members-stop-btn')?.querySelector('button') as HTMLButtonElement;
      expect(stoppingButton.textContent).toContain('Stopping…');
      expect(stoppingButton.disabled).toBe(true);
      expect(query('import-members-close-btn')).toBeNull();
      component.stopImport();
      expect(component.stopReason()).toBe('You stopped the import.');

      respond(0);
      await render();

      expect(pending).toHaveLength(1);
      expect(component.phase()).toBe('results');
      expect(component.stopping()).toBe(false);
      expect(component.addedCount()).toBe(25);
      expect(component.notSubmittedCount()).toBe(35);
      expect(component.rows()[25].reason).toBe('Not sent: You stopped the import.');
      expect(query('import-members-stop-reason')?.textContent).toContain('The import stopped: You stopped the import.');
      expect(query('import-members-stop-btn')).toBeNull();
      expect(query('import-members-retry-btn')?.textContent).toContain('Retry 35');
      component.close();
      expect(dialogRef.close).toHaveBeenCalledWith();
    });

    it('clears the manual stopping state before retrying unsent rows', async () => {
      await uploadMembers(emails(30));
      component.startImport();
      component.stopImport();
      respond(0);
      expect(component.phase()).toBe('results');

      component.retryFailed();
      await render();

      expect(component.phase()).toBe('importing');
      expect(component.stopping()).toBe(false);
      expect(component.stopReason()).toBeNull();
      expect(query('import-members-progress')?.textContent).toContain('Importing members…');
      expect(query('import-members-processed-count')?.textContent?.trim()).toBe('0 of 5 processed');
      expect((query('import-members-stop-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(false);
      respond(1);
      expect(component.addedCount()).toBe(30);
    });

    it('keeps a lost in-flight response unknown when stopped mid-batch', async () => {
      await uploadMembers(emails(30));
      vi.useFakeTimers();
      component.startImport();
      component.stopImport();
      failBulk(0, 0);
      fixture.detectChanges();

      expect(component.phase()).toBe('results');
      expect(component.paused()).toBe(false);
      expect(
        component
          .rows()
          .slice(0, 25)
          .every((row) => row.status === 'unknown' && row.uncertain)
      ).toBe(true);
      expect(component.rows()[0].reason).toContain('outcome of an earlier attempt is unknown');
      expect(
        component
          .rows()
          .slice(25)
          .every((row) => row.status === 'not_submitted')
      ).toBe(true);
      vi.advanceTimersByTime(120_000);
      expect(pending).toHaveLength(1);
    });

    it('does not start a pause when the in-flight batch is throttled after Stop', async () => {
      await uploadMembers(emails(30));
      vi.useFakeTimers();
      component.startImport();
      component.stopImport();
      failBulk(0, 429, { 'Retry-After': '30' });
      fixture.detectChanges();

      expect(component.paused()).toBe(false);
      expect(component.pauseCount()).toBe(0);
      expect(query('import-members-paused-notice')).toBeNull();
      expect(component.phase()).toBe('results');
      expect(component.notSubmittedCount()).toBe(30);
      expect(component.stopReason()).toBe('You stopped the import.');
      vi.advanceTimersByTime(120_000);
      expect(pending).toHaveLength(1);
    });

    it('records added, existing and invalid rows, and never retries invalid rows', async () => {
      await uploadMembers('ada@example.com\ngrace@example.com\nlin@example.com');
      component.startImport();
      respond(0, {
        1: { status: 'skipped', reason: 'already_member' },
        2: { status: 'failed', reason: 'invalid', message: 'organization website is not a valid URL' },
      });
      await render();

      expect(component.phase()).toBe('results');
      expect(component.rows().map((row) => row.status)).toEqual(['added', 'skipped', 'failed']);
      expect(query('import-members-row-4')?.textContent).toContain('organization website is not a valid URL. Fix this row in the file and import it again.');
      expect(query('import-members-status')?.textContent).toContain('1 added, 1 skipped, 1 failed.');
      expect(query('import-members-retry-help')).not.toBeNull();
      expect(component.canRetry()).toBe(false);
      component.close();
      expect(dialogRef.close).toHaveBeenCalledWith();
    });

    it('pauses for Retry-After on a 429, then resubmits the throttled chunk', async () => {
      await uploadMembers(emails(30));
      vi.useFakeTimers();
      component.startImport();
      respond(0);
      failBulk(1, 429, { 'Retry-After': '30' });
      fixture.detectChanges();

      expect(component.paused()).toBe(true);
      expect(component.waitingCount()).toBe(5);
      expect(component.statusMessage()).toBe('Importing members: 25 of 30 processed.');
      expect(query('import-members-waiting-notice')?.textContent).toBe("Waiting for the service. We'll retry automatically.");
      expect(query('import-members-stop-btn')).not.toBeNull();
      expect(console.error).toHaveBeenCalledExactlyOnceWith('CSV member import chunk failed', { status: 429 });

      const resumeAt = component.resumeAt();
      vi.advanceTimersByTime(29_999);
      fixture.detectChanges();
      expect(pending).toHaveLength(2);
      expect(component.resumeAt()).toBe(resumeAt);
      expect(query('import-members-waiting-notice')?.textContent).toBe("Waiting for the service. We'll retry automatically.");
      expect(query('import-members-status')?.textContent).toContain('Importing members: 25 of 30 processed.');
      vi.advanceTimersByTime(1);
      expect(pending).toHaveLength(3);
      expect(sentEmails(2)).toEqual(emails(5, 25).split('\n'));
      expect(component.paused()).toBe(false);

      respond(2);
      expect(component.phase()).toBe('results');
      expect(component.addedCount()).toBe(30);
      fixture.detectChanges();
      expect(component.retryNotBefore()).toBe(0);
      expect(query('import-members-retry-deadline')).toBeNull();
    });

    it('retries only a missing result and preserves the existing-member outcome on recovery', async () => {
      await uploadMembers('ada@example.com\ngrace@example.com');
      vi.useFakeTimers();
      component.startImport();
      pending[0].response.next({
        results: [{ index: 0, email: 'ada@example.com', status: 'added', retryable: false, member_uid: 'member-0' }],
        added: 1,
        skipped: 0,
        failed: 0,
      });
      pending[0].response.complete();

      expect(component.rows().map((row) => row.status)).toEqual(['added', 'waiting']);
      expect(component.rows()[1].uncertain).toBe(true);
      expect(component.batchSettled()).toBe(1);
      await render();
      expect(query('import-members-row-status-3')?.textContent).toBe('Pending');
      expect(query('import-members-row-3')?.textContent).not.toContain('No result came back');
      expect(query('import-members-spinner')).not.toBeNull();
      expect(query('import-members-processed-count')?.textContent?.trim()).toBe('1 of 2 processed');
      vi.advanceTimersByTime(14_999);
      expect(pending).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(sentEmails(1)).toEqual(['grace@example.com']);
      respond(1, { 0: { status: 'skipped', reason: 'already_member' } });

      expect(component.rows()[1]).toMatchObject({ status: 'skipped', conflict: true, uncertain: false });
      expect(component.rows()[1].reason).toContain('earlier addition could not be confirmed');
      expect(component.addedCount()).toBe(1);
      expect(component.conflictCount()).toBe(1);
      expect(component.phase()).toBe('results');
      expect(committeeService.revokeCommitteeInvite).not.toHaveBeenCalled();
    });

    it('waits on temporary and not-attempted rows, then resubmits only those rows', async () => {
      await uploadMembers('ada@example.com\ngrace@example.com\nlin@example.com');
      vi.useFakeTimers();
      component.startImport();
      respond(0, {
        1: { status: 'failed', reason: 'temporary', retryable: true },
        2: { status: 'failed', reason: 'not_attempted', retryable: true },
      });

      expect(component.rows().map((row) => row.status)).toEqual(['added', 'waiting', 'waiting']);
      expect(component.rows()[1].uncertain).toBe(true);
      await render();
      expect(query('filter-pill-waiting')?.textContent).toContain('Pending (2)');
      expect(query('import-members-row-status-3')?.textContent).toBe('Pending');
      expect(query('import-members-row-status-4')?.textContent).toBe('Pending');
      expect(query('import-members-row-3')?.textContent).not.toContain('temporary problem');
      expect(query('import-members-row-4')?.textContent).not.toContain('sent automatically');
      expect(query('import-members-processed-count')?.textContent?.trim()).toBe('1 of 3 processed');
      vi.advanceTimersByTime(14_999);
      expect(pending).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(sentEmails(1)).toEqual(['grace@example.com', 'lin@example.com']);

      respond(1);
      expect(component.phase()).toBe('results');
      expect(component.addedCount()).toBe(3);
    });

    it('stops after the third pause and preserves unknown outcomes for Retry', async () => {
      await uploadMembers('ada@example.com');
      vi.useFakeTimers();
      component.startImport();
      for (const [call, delay] of [
        [0, 15_000],
        [1, 30_000],
        [2, 60_000],
      ]) {
        failBulk(call, 503);
        expect(component.paused()).toBe(true);
        vi.advanceTimersByTime(delay);
      }
      expect(pending).toHaveLength(4);
      failBulk(3, 503);
      fixture.detectChanges();

      expect(component.phase()).toBe('results');
      expect(component.paused()).toBe(false);
      expect(component.stopReason()).toBe('Automatic recovery has stopped after three pauses. Review the outcomes before retrying.');
      expect(component.rows()[0]).toMatchObject({ status: 'unknown', uncertain: true });
      expect(component.retryableCount()).toBe(1);
      expect(query('filter-pill-unknown')?.textContent).toContain('Outcome unknown (1)');
      expect(query('filter-pill-not_submitted')).toBeNull();
      expect(query('import-members-retry-btn')?.textContent).toContain('Retry 1');
      expect(query('import-members-stop-reason')?.textContent).toContain('Automatic recovery has stopped');
      expect(query('import-members-row-2')?.textContent).toContain('outcome of an earlier attempt is unknown');
      expect(query('import-members-spinner')).toBeNull();

      component.retryFailed();
      expect(pending).toHaveLength(5);
      expect(component.pauseCount()).toBe(0);
      failBulk(4, 403);
      component.close();
      expect(dialogRef.close).toHaveBeenCalledWith();
    });

    it('stops during a pause without sending anything else', async () => {
      await uploadMembers(emails(30));
      vi.useFakeTimers();
      component.startImport();
      failBulk(0, 429, { 'Retry-After': '30' });
      fixture.detectChanges();
      (query('import-members-stop-btn')?.querySelector('button') as HTMLButtonElement).click();

      expect(component.phase()).toBe('results');
      expect(component.stopReason()).toBe('You stopped the import.');
      expect(component.rows().every((row) => row.status === 'not_submitted')).toBe(true);
      expect(component.rows()[0].reason).toBe('Not sent: You stopped the import.');
      expect(component.rows()[29].reason).toBe('Not sent: You stopped the import.');
      vi.advanceTimersByTime(120_000);
      expect(pending).toHaveLength(1);
      expect(component.retryableCount()).toBe(30);
    });

    it('keeps lost-response attempts unknown on Stop and Close while later chunks remain unsent', async () => {
      await uploadMembers(emails(30));
      vi.useFakeTimers();
      component.startImport();
      failBulk(0, 0);
      component.stopImport();
      fixture.detectChanges();

      expect(
        component
          .rows()
          .slice(0, 25)
          .every((row) => row.status === 'unknown' && row.uncertain)
      ).toBe(true);
      expect(component.rows()[0].reason).toContain('outcome of an earlier attempt is unknown');
      expect(
        component
          .rows()
          .slice(25)
          .every((row) => row.status === 'not_submitted' && !row.uncertain)
      ).toBe(true);
      expect(query('filter-pill-unknown')?.textContent).toContain('Outcome unknown (25)');
      expect(query('filter-pill-not_submitted')?.textContent).toContain('Not yet submitted (5)');
      component.close();
      expect(dialogRef.close).toHaveBeenCalledWith();
      vi.advanceTimersByTime(120_000);
      expect(pending).toHaveLength(1);
    });

    it.each(['seconds', 'date'])('stops for a long %s cooldown and guards manual Retry until its deadline', async (format) => {
      await uploadMembers(emails(30));
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
      component.startImport();
      const header = format === 'seconds' ? '300' : new Date(Date.now() + 300_000).toUTCString();
      failBulk(0, 429, { 'Retry-After': header });
      fixture.detectChanges();

      expect(component.phase()).toBe('results');
      expect(component.paused()).toBe(false);
      expect(component.rows().every((row) => row.status === 'not_submitted')).toBe(true);
      expect(component.stopReason()).toContain('cooldown exceeds');
      expect(query('import-members-retry-deadline')?.textContent).toContain('Retry no earlier than');
      expect((query('import-members-retry-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
      vi.advanceTimersByTime(299_999);
      component.retryFailed();
      expect(pending).toHaveLength(1);
      vi.advanceTimersByTime(1);
      fixture.detectChanges();
      expect(query('import-members-retry-deadline')).toBeNull();
      expect((query('import-members-retry-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(false);
      component.retryFailed();
      expect(pending).toHaveLength(2);
      respond(1);
      respond(2);
      expect(component.addedCount()).toBe(30);
    });

    it('retains the cooldown when Stop ends a short pause', async () => {
      await uploadMembers('ada@example.com');
      vi.useFakeTimers();
      component.startImport();
      failBulk(0, 429, { 'Retry-After': '30' });
      component.stopImport();
      component.retryFailed();
      expect(pending).toHaveLength(1);
      vi.advanceTimersByTime(30_000);
      component.retryFailed();
      expect(pending).toHaveLength(2);
    });

    it('preserves uncertainty if a retry is refused before Stop', async () => {
      await uploadMembers('ada@example.com');
      vi.useFakeTimers();
      component.startImport();
      failBulk(0, 0);
      vi.advanceTimersByTime(15_000);
      failBulk(1, 403);
      expect(component.rows()[0]).toMatchObject({ status: 'unknown', uncertain: true });
      component.close();
      expect(dialogRef.close).toHaveBeenCalledWith();
    });

    it.each([
      [401, false, 'Your session has expired. Sign in again, then retry.'],
      [403, false, 'You no longer have permission to manage this group.'],
      [404, false, 'This group could not be found.'],
      [401, true, 'Your session has expired. Sign in again, then retry.'],
      [403, true, 'You no longer have permission to manage this group.'],
      [404, true, 'This group could not be found.'],
    ])('stops sending after HTTP %i with manual stop %s and keeps unsent rows retryable', async (status, manualStop, reason) => {
      await uploadMembers(emails(30));
      component.startImport();
      if (manualStop) {
        component.stopImport();
        expect(component.stopping()).toBe(true);
      }
      failBulk(0, status);
      await render();

      expect(pending).toHaveLength(1);
      expect(component.phase()).toBe('results');
      expect(component.stopReason()).toBe(reason);
      expect(component.stopping()).toBe(false);
      expect(console.error).toHaveBeenCalledExactlyOnceWith('CSV member import chunk failed', { status });
      expect(component.rows().every((row) => row.status === 'not_submitted')).toBe(true);
      expect(component.rows()[0].reason).toBe(`Not sent: ${reason}`);
      expect(component.rows()[25].reason).toBe(`Not sent: ${reason}`);
      expect(query('import-members-stop-reason')?.textContent).toContain(reason);
      expect(query('import-members-stop-reason')?.textContent).toContain('marked Not yet submitted');
      expect(component.retryableCount()).toBe(30);

      component.retryFailed();
      expect(component.stopReason()).toBeNull();
      expect(sentEmails(1)).toEqual(emails(25).split('\n'));
    });

    it('fails a rejected chunk for good and still sends the next chunk', async () => {
      await uploadMembers(emails(30));
      component.startImport();
      failBulk(0, 400);

      expect(pending).toHaveLength(2);
      respond(1);
      await render();

      expect(component.failedCount()).toBe(25);
      expect(component.addedCount()).toBe(5);
      expect(component.rows()[0]).toMatchObject({ status: 'failed', retryable: false });
      expect(component.rows()[0].reason).toBe('Upstream said 400. Fix the file and import it again.');
      expect(component.stopReason()).toBeNull();
      expect(component.canRetry()).toBe(false);
    });

    it('keeps resuming after the dialog is destroyed mid-pause', async () => {
      await uploadMembers('ada@example.com');
      vi.useFakeTimers();
      component.startImport();
      failBulk(0, 429, { 'Retry-After': '5' });
      expect(component.retryNotBefore()).toBeGreaterThan(0);
      fixture.destroy();

      vi.advanceTimersByTime(5_000);
      expect(pending).toHaveLength(2);
      respond(1);
      const run = TestBed.inject(CommitteeMemberImportService).getRun(OPEN_GROUP.uid);
      expect(run).toMatchObject({ status: 'settled', stopReason: null });
      expect(run?.rows[0].status).toBe('added');
    });

    it('sends the next chunk after the dialog is hidden or destroyed mid-import', async () => {
      await uploadMembers(emails(30));
      component.startImport();
      await render();
      query('import-members-background-btn')?.querySelector('button')?.click();
      expect(dialogRef.close).toHaveBeenCalledExactlyOnceWith();
      fixture.destroy();

      respond(0);
      expect(pending).toHaveLength(2);
      respond(1);
      const run = TestBed.inject(CommitteeMemberImportService).getRun(OPEN_GROUP.uid);
      expect(run?.status).toBe('settled');
      expect(run?.rows.filter((row) => row.status === 'added')).toHaveLength(30);
    });

    it('offers Continue in background with same-tab guidance only while importing', async () => {
      await uploadMembers(emails(30));
      expect(query('import-members-background-btn')).toBeNull();
      component.startImport();
      await render();

      expect(query('import-members-background-notice')?.textContent).toContain(
        'You can keep working in LFX. Keep this tab open; refreshing or closing it interrupts the import.'
      );
      expect(query('import-members-close-btn')).toBeNull();
      expect(query('import-members-stop-btn')).not.toBeNull();
      expect(query('import-members-run-source')?.textContent).toContain('members.csv');

      respond(0);
      respond(1);
      await render();
      expect(query('import-members-background-btn')).toBeNull();
      expect(query('import-members-background-notice')).toBeNull();
      expect(query('import-members-close-btn')?.textContent).toContain('Close');
    });

    it('ignores Escape while a file is previewed, so the parsed rows are kept', async () => {
      await uploadMembers(emails(3));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

      expect(dialogRef.close).not.toHaveBeenCalled();
      expect(component.phase()).toBe('preview');
      expect(component.rows()).toHaveLength(3);
      expectNothingWritten();
    });

    it('hides a running import on Escape without stopping it, then hides its report', async () => {
      await uploadMembers(emails(30));
      component.startImport();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(dialogRef.close).toHaveBeenCalledExactlyOnceWith();

      fixture.destroy();
      respond(0);
      expect(pending).toHaveLength(2);
      respond(1);

      await createDialog();
      expect(component.phase()).toBe('results');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(dialogRef.close).toHaveBeenCalledTimes(2);
      expect(TestBed.inject(CommitteeMemberImportService).getRun(OPEN_GROUP.uid)?.status).toBe('settled');
    });

    it("reopens a run with the rules its rows were validated against, not the group's current settings", async () => {
      await uploadMembers(emails(3));
      component.startImport();
      const confirmedRules = component.rules;
      fixture.destroy();

      const config = TestBed.inject(DynamicDialogConfig);
      config.data = { ...config.data, committee: VOTING_GROUP, attach: true };
      await createDialog();

      expect(component.rules).toEqual(confirmedRules);
      expect(component.rules.votingEnabled).toBe(false);
      expect(component.fieldGuide.map(({ column }) => column)).not.toContain('voting_status');
    });

    it('closes a reattached view without offering a new preview when no run is retained', async () => {
      await reattach();
      expect(dialogRef.close).toHaveBeenCalledExactlyOnceWith();
      expect(component.phase()).toBe('select');
      expect(pending).toHaveLength(0);
    });

    it('closes instead of reverting to the sent preview when the run is revoked', async () => {
      await uploadMembers(emails(30));
      component.startImport();
      await render();
      TestBed.inject(CommitteeMemberImportService).revoke(OPEN_GROUP.uid);
      await render();

      expect(dialogRef.close).toHaveBeenCalledExactlyOnceWith();
      expect(component.rows()).toEqual([]);
      component.startImport();
      expect(pending).toHaveLength(1);
    });

    it('shows a retained run when reopened instead of resubmitting it', async () => {
      await uploadMembers(emails(30));
      component.form.controls.send_notification.setValue(true);
      component.startImport();
      fixture.destroy();
      // The hidden run keeps going until Stop import ends it after the in-flight batch.
      TestBed.inject(CommitteeMemberImportService).stop(OPEN_GROUP.uid);
      respond(0);

      // The host reopens with a fresh roster that already includes the run's own additions.
      const config = TestBed.inject(DynamicDialogConfig);
      config.data = {
        ...config.data,
        existingMembers: emails(25)
          .split('\n')
          .map((email) => ({ email }) as CommitteeMember),
      };
      await createDialog();
      expect(component.phase()).toBe('results');
      expect(component.addedCount()).toBe(25);
      expect(component.notSubmittedCount()).toBe(5);
      expect(component.form.controls.send_notification.value).toBe(true);
      expect(component.canChooseFile()).toBe(false);
      expect(pending).toHaveLength(1);

      component.retryFailed();
      expect(sentEmails(1)).toEqual(emails(5, 25).split('\n'));
      expect(pending[1].options).toEqual({ skipNotification: false });
      respond(1);
      component.close();
      expect(dialogRef.close).toHaveBeenCalledExactlyOnceWith();
      expect(TestBed.inject(CommitteeMemberImportService).getRun(OPEN_GROUP.uid)).toMatchObject({ status: 'settled', reconciliationTarget: 30 });
    });

    it('unlocks notifications when a retry settles before phase emissions observe it', async () => {
      await uploadMembers('ada@example.com');
      component.startImport();
      failBulk(0, 403);
      await render();
      expect(component.form.controls.send_notification.enabled).toBe(true);

      component.retryFailed();
      expect(component.form.controls.send_notification.disabled).toBe(true);
      failBulk(1, 403);
      await render();

      expect(component.phase()).toBe('results');
      expect(component.form.controls.send_notification.enabled).toBe(true);
      query('import-members-send-notification')?.querySelector('input')?.click();
      component.retryFailed();
      expect(pending[2].options).toEqual({ skipNotification: false });
    });

    it('unlocks notifications when an attached run settles before its first emission', async () => {
      await uploadMembers('ada@example.com');
      component.form.controls.send_notification.setValue(true);
      component.startImport();
      fixture.destroy();

      // Attach while the hidden run still awaits its in-flight batch; do not flush effects yet.
      fixture = TestBed.createComponent(ImportMembersDialogComponent);
      component = fixture.componentInstance;
      expect(component.form.controls.send_notification.disabled).toBe(true);
      respond(0);
      await render();

      expect(component.phase()).toBe('results');
      expect(component.form.controls.send_notification.enabled).toBe(true);
      expect(component.form.controls.send_notification.value).toBe(true);
      expect(pending).toHaveLength(1);
    });

    it.each([false, true])('preserves results and blocks writes during Close with reopened run %s', async (reopened) => {
      await uploadMembers('ada@example.com\ngrace@example.com');
      component.startImport();
      component.stopImport();
      respond(0, { 1: { status: 'failed', reason: 'temporary', retryable: true } });
      await render();
      if (reopened) {
        fixture.destroy();
        await createDialog();
      }
      expect(component.canRetry()).toBe(true);
      const results = component.rows();
      component.close();
      await render();

      // Close only hides the report; the retained run keeps it for a later view.
      expect(TestBed.inject(CommitteeMemberImportService).getRun(OPEN_GROUP.uid)?.status).toBe('settled');
      expect(component.phase()).toBe('results');
      expect(component.rows()).toEqual(results);
      expect(query('import-members-summary')).not.toBeNull();
      expect(query('import-members-guidance')).toBeNull();
      expect(component.canImport()).toBe(false);
      expect(component.canRetry()).toBe(false);
      expect(component.canChooseFile()).toBe(false);
      component.startImport();
      component.retryFailed();
      await uploadMembers('other@example.com');
      component.close();
      expect(pending).toHaveLength(1);
      expect(component.form.controls.send_notification.disabled).toBe(true);
      expect(dialogRef.close).toHaveBeenCalledExactlyOnceWith();
    });

    it('discards the closing snapshot when the observed user changes', async () => {
      await uploadMembers('ada@example.com');
      component.startImport();
      respond(0);
      component.close();
      user.set({ sub: 'synthetic-replacement' });

      expect(component.rows()).toEqual([]);
      await render();
      expect(component.rows()).toEqual([]);
      expect(component.fileName()).toBeNull();
      expect(component.canImport()).toBe(false);
      expect(pending).toHaveLength(1);
    });

    it('keeps the report after Close until it is dismissed, then the next import starts fresh', async () => {
      await uploadMembers('ada@example.com');
      component.startImport();
      respond(0);
      component.close();
      expect(dialogRef.close).toHaveBeenCalledExactlyOnceWith();
      const importService = TestBed.inject(CommitteeMemberImportService);
      expect(importService.getRun(OPEN_GROUP.uid)?.status).toBe('settled');

      fixture.destroy();
      await createDialog();
      expect(component.phase()).toBe('results');
      expect(component.addedCount()).toBe(1);

      // Dismissal from the Members tab closes a view still showing the report.
      importService.dismiss(OPEN_GROUP.uid);
      await render();
      expect(dialogRef.close).toHaveBeenCalledTimes(2);

      fixture.destroy();
      await createDialog();
      expect(component.phase()).toBe('select');
      await uploadMembers('grace@example.com');
      component.startImport();
      expect(sentEmails(1)).toEqual(['grace@example.com']);
    });

    it('closes without a result and resubmits nothing when the observed user changes', async () => {
      await uploadMembers(emails(30));
      component.startImport();
      user.set({ sub: 'synthetic-replacement' });
      // The previous subject's preview cannot be started again, even before the dialog reacts.
      expect(component.canImport()).toBe(false);
      component.startImport();
      expect(pending).toHaveLength(1);

      TestBed.tick();
      await fixture.whenStable();
      expect(dialogRef.close).toHaveBeenCalledExactlyOnceWith();
      expect(component.rows()).toEqual([]);
      expect(component.fileName()).toBeNull();
      respond(0);
      expect(pending).toHaveLength(1);
    });
  });

  describe('organizations and invitations', () => {
    it('sends each row its own organization for an organization-required group', async () => {
      await setup(VOTING_GROUP);
      await upload(
        [
          'email,first_name,last_name,organization_name,organization_website,role,voting_status',
          'ada@example.com,First,Last,Acme Motors,https://acme-motors.example,Chair,Voting Rep',
          'grace@example.com,First,Last,Vendor Corp,https://vendor-corp.example,None,Observer',
        ].join('\n')
      );
      component.startImport();

      expect(pending[0].members).toEqual([
        {
          email: 'ada@example.com',
          organization: { id: null, name: 'Acme Motors', website: 'https://acme-motors.example' },
          first_name: 'First',
          last_name: 'Last',
          role: { name: 'Chair' },
          voting: { status: 'Voting Rep' },
        },
        {
          email: 'grace@example.com',
          organization: { id: null, name: 'Vendor Corp', website: 'https://vendor-corp.example' },
          first_name: 'First',
          last_name: 'Last',
          role: { name: 'None' },
          voting: { status: 'Observer' },
        },
      ]);
      expect(query('import-members-guide-voting_status')).not.toBeNull();
    });

    it.each(['lost successful create', 'concurrent addition', 'stale preview snapshot'])(
      'preserves existing-member skips after a %s instead of attributing creation or revoking invites',
      async () => {
        await setup(OPEN_GROUP, [], [{ uid: 'invite-1', invitee_email: 'ada@example.com', status: 'pending' }]);
        await upload('email,first_name,last_name,role\nada@example.com,First,Last,Chair');
        vi.useFakeTimers();
        component.startImport();
        // These histories are indistinguishable on the wire: no response, then membership exists.
        failBulk(0, 0);
        expect(component.rows()[0]).toMatchObject({ status: 'waiting', uncertain: true });
        vi.advanceTimersByTime(15_000);
        respond(1, { 0: { status: 'skipped', reason: 'already_member', member_uid: 'existing-member' } });

        expect(component.rows()[0]).toMatchObject({ status: 'skipped', conflict: true, uncertain: false });
        expect(component.rows()[0].reason).toContain('imported details may not have been applied');
        expect(component.conflictCount()).toBe(1);
        expect(committeeService.revokeCommitteeInvite).not.toHaveBeenCalled();
        expect(component.phase()).toBe('results');
        expect(component.addedCount()).toBe(0);
        component.close();
        expect(dialogRef.close).toHaveBeenCalledWith();
      }
    );

    it('keeps going after a rate-limited invite cleanup, with a warning on the added row', async () => {
      await setup(OPEN_GROUP, [], [{ uid: 'invite-1', invitee_email: 'person0@example.com', status: 'pending' }]);
      await uploadMembers(emails(30));
      component.startImport();
      respond(0);
      // The next chunk waits for this chunk's cleanup.
      expect(pending).toHaveLength(1);

      revokeResponses[0].error(new HttpErrorResponse({ status: 429 }));
      expect(pending).toHaveLength(2);
      expect(component.stopReason()).toBeNull();
      expect(component.rows()[0]).toMatchObject({ status: 'added' });
      expect(component.rows()[0].cleanupWarning).toContain('pending invitation could not be revoked');

      respond(1);
      expect(component.phase()).toBe('results');
      expect(component.addedCount()).toBe(30);
    });

    it.each([
      [401, false, 'Your session has expired. Sign in again, then retry.'],
      [403, false, 'You no longer have permission to manage this group.'],
      [404, false, 'The pending invitation could not be found. Review pending invitations before retrying.'],
      [401, true, 'Your session has expired. Sign in again, then retry.'],
      [403, true, 'You no longer have permission to manage this group.'],
      [404, true, 'The pending invitation could not be found. Review pending invitations before retrying.'],
    ])('shows cleanup HTTP %i immediately with manual stop %s while another revoke is pending', async (status, manualStop, reason) => {
      await setup(
        OPEN_GROUP,
        [],
        [
          { uid: 'invite-1', invitee_email: 'person0@example.com', status: 'pending' },
          { uid: 'invite-2', invitee_email: 'person1@example.com', status: 'pending' },
        ]
      );
      await uploadMembers(emails(30));
      component.startImport();
      respond(0);
      expect(revokeResponses).toHaveLength(2);
      if (manualStop) {
        component.stopImport();
        await render();
        expect(component.stopping()).toBe(true);
        expect(query('import-members-stop-reason')).toBeNull();
      }

      revokeResponses[0].error(new HttpErrorResponse({ status }));
      await render();

      expect(component.phase()).toBe('importing');
      expect(component.stopping()).toBe(false);
      expect(component.stopReason()).toBe(reason);
      expect(query('import-members-stop-reason')?.textContent).toContain(reason);
      expect(query('import-members-progress')?.textContent).not.toContain('Stopping after the current batch');
      expect(component.statusMessage()).not.toContain('Stopping after the current batch');
      expect((query('import-members-stop-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
      expect(revokeResponses[1].observed).toBe(true);
      expect(pending).toHaveLength(1);
      component.stopImport();
      expect(component.stopReason()).toBe(reason);

      revokeResponses[1].error(new HttpErrorResponse({ status: status === 404 ? 403 : 404 }));
      await render();

      expect(component.phase()).toBe('results');
      expect(pending).toHaveLength(1);
      expect(component.addedCount()).toBe(25);
      expect(component.notSubmittedCount()).toBe(5);
      expect(component.rows()[0].cleanupWarning).toContain('pending invitation could not be revoked');
      expect(query('import-members-stop-reason')?.textContent).toContain(reason);
      expect(component.stopReason()).toBe(reason);
    });

    it.each([401, 403, 404])('stops queued chunks after cleanup HTTP %i while retaining the added member', async (status) => {
      await setup(OPEN_GROUP, [], [{ uid: 'invite-1', invitee_email: 'person0@example.com', status: 'pending' }]);
      await uploadMembers(emails(30));
      component.startImport();
      respond(0);

      revokeResponses[0].error(new HttpErrorResponse({ status }));
      await render();

      expect(pending).toHaveLength(1);
      expect(component.rows().map((row) => row.status)).toEqual([...Array(25).fill('added'), ...Array(5).fill('not_submitted')]);
      expect(component.rows()[0].cleanupWarning).toContain('pending invitation could not be revoked');
      expect(component.rows()[25].reason).toContain('Not sent');
      expect(component.stopReason()).toBeTruthy();
      if (status === 404) {
        expect(component.stopReason()).toContain('invitation');
        expect(component.stopReason()).not.toContain('group could not be found');
      }
      expect(console.error).toHaveBeenCalledExactlyOnceWith('CSV member import invitation cleanup failed', { status });
      expect(query('import-members-stop-reason')).not.toBeNull();
      expect(component.canRetry()).toBe(true);

      component.retryFailed();
      expect(component.stopReason()).toBeNull();
      expect(sentEmails(1)).toEqual(emails(5, 25).split('\n'));
      respond(1);
      await render();
      expect(component.addedCount()).toBe(30);
      expect(component.canRetry()).toBe(false);
      expect(committeeService.revokeCommitteeInvite).toHaveBeenCalledTimes(1);
    });

    it('revokes a matching pending invite after adding, warns if that fails, and never creates invites', async () => {
      await setup(
        OPEN_GROUP,
        [],
        [
          { uid: 'invite-1', invitee_email: 'Ada@Example.com', status: 'pending' },
          { uid: 'invite-2', invitee_email: 'grace@example.com', status: 'accepted' },
        ]
      );
      await uploadMembers('ada@example.com\ngrace@example.com');
      component.startImport();
      respond(0);

      expect(committeeService.revokeCommitteeInvite).toHaveBeenCalledTimes(1);
      expect(committeeService.revokeCommitteeInvite).toHaveBeenCalledWith('committee-1', 'invite-1');
      revokeResponses[0].error(new HttpErrorResponse({ status: 500 }));
      await render();

      expect(component.rows().map((row) => row.status)).toEqual(['added', 'added']);
      expect(component.rows()[0].cleanupWarning).toContain('pending invitation could not be revoked');
      expect(console.error).toHaveBeenCalledExactlyOnceWith('CSV member import invitation cleanup failed', { status: 500 });
      expect(query('import-members-cleanup-warning')).not.toBeNull();
      expect(component.canRetry()).toBe(false);
      expect(committeeService.createCommitteeInvite).not.toHaveBeenCalled();
    });
  });

  describe('pasted emails (#7154)', () => {
    let lookups: Subject<CommitteeMemberNameLookupResponse>[];

    async function setupPaste(committee: Committee = OPEN_GROUP, existingMembers: Partial<CommitteeMember>[] = []): Promise<void> {
      lookups = [];
      await setup(committee, existingMembers, [], false, 'paste');
      committeeService.lookupMemberNames.mockImplementation(() => {
        const response = new Subject<CommitteeMemberNameLookupResponse>();
        lookups.push(response);
        return response;
      });
    }

    async function paste(text: string): Promise<void> {
      component.pasteForm.controls.emails.setValue(text);
      component.previewPaste();
      await render();
    }

    async function answer(call: number, results: CommitteeMemberNameLookupResponse['results'] = []): Promise<void> {
      lookups[call].next({ results });
      lookups[call].complete();
      await render();
    }

    async function type(testId: string, value: string): Promise<void> {
      const input = query(testId)?.querySelector('input') as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await render();
    }

    it('shows the notification choice, off, before anything is previewed or imported', async () => {
      await setupPaste();
      await render();

      expect(query('import-members-send-notification')).not.toBeNull();
      expect(component.form.controls.send_notification.value).toBe(false);
      expect(query('import-members-paste')?.textContent).toContain('only if you tick the box below');
      expect(fixture.nativeElement.textContent).not.toContain('No invitations are created');
      expect(query('import-members-file-input')).toBeNull();
    });

    it('fills looked-up names, holds Import until the lookup ends, and asks only for the rest inline', async () => {
      await setupPaste();
      await paste('ada@example.com, grace@example.com; Alan Sample <alan@example.com>');

      expect(committeeService.lookupMemberNames).toHaveBeenCalledExactlyOnceWith('committee-1', ['ada@example.com', 'grace@example.com']);
      expect(component.canImport()).toBe(false);

      await answer(0, [{ email: 'ada@example.com', first_name: 'Ada', last_name: 'Sample', source: 'account' }]);

      expect(component.rows().map((row) => row.status)).toEqual(['ready', 'invalid', 'ready']);
      expect(query('import-members-name-source-1')?.textContent).toContain('LF account');
      expect(query('import-members-name-source-3')?.textContent).toContain('Typed');
      expect(query('import-members-first-name-1')).toBeNull();
      expect(query('import-members-first-name-2')).not.toBeNull();
      expect(component.canImport()).toBe(true);
    });

    it('makes a row Ready once both names are typed, keeping its inputs', async () => {
      await setupPaste();
      await paste('grace@example.com');
      await answer(0);
      const first = query('import-members-first-name-1');

      await type('import-members-first-name-1', 'Grace');
      expect(component.rows()[0].status).toBe('invalid');
      await type('import-members-last-name-1', 'Sample');

      expect(component.rows()[0].status).toBe('ready');
      expect(query('import-members-first-name-1')).toBe(first);
      expect(query('import-members-name-source-1')?.textContent).toContain('Typed');
    });

    it('leaves the text as typed while the row takes the trimmed name', async () => {
      await setupPaste();
      await paste('grace@example.com');
      await answer(0);

      await type('import-members-first-name-1', 'Mary ');

      expect(query('import-members-first-name-1')?.querySelector('input')?.value).toBe('Mary ');
      expect(component.rows()[0].cells.first_name).toBe('Mary');
    });

    it('never sends a row without both names', async () => {
      await setupPaste();
      await paste('ada@example.com\ngrace@example.com');
      await answer(0, [{ email: 'ada@example.com', first_name: 'Ada', last_name: 'Sample', source: 'existing_record' }]);
      await type('import-members-first-name-2', 'Grace');
      await type('import-members-last-name-2', '   ');

      component.startImport();

      expect(pending[0].members).toEqual([{ email: 'ada@example.com', first_name: 'Ada', last_name: 'Sample' }]);
      expect(pending[0].options).toEqual({ skipNotification: true });
    });

    it('looks names up in chunks and skips people already in the group', async () => {
      await setupPaste(OPEN_GROUP, [{ email: 'person0@example.com' }]);
      await paste(emails(MEMBER_NAME_LOOKUP_MAX_EMAILS + 2));

      expect(committeeService.lookupMemberNames).toHaveBeenCalledTimes(1);
      expect(committeeService.lookupMemberNames.mock.calls[0][1]).toHaveLength(MEMBER_NAME_LOOKUP_MAX_EMAILS);
      expect(committeeService.lookupMemberNames.mock.calls[0][1]).not.toContain('person0@example.com');
      await answer(0);
      expect(committeeService.lookupMemberNames.mock.calls[1][1]).toHaveLength(1);
      await answer(1);
      expect(component.lookingUp()).toBe(false);
    });

    it('falls back to inline entry when the lookup fails, logging only the status', async () => {
      await setupPaste();
      await paste('ada@example.com');

      lookups[0].error(new HttpErrorResponse({ status: 429 }));
      await render();

      expect(component.lookingUp()).toBe(false);
      expect(query('import-members-first-name-1')).not.toBeNull();
      expect(query('import-members-file-notices')?.textContent).toContain("Couldn't look up names for 1 addresses");
      expect(console.error).toHaveBeenCalledExactlyOnceWith('Member name lookup failed', { status: 429 });
    });

    it('looks up the pasted spelling, masks the dialog from Session Replay and refuses oversized text', async () => {
      await setupPaste();
      await paste('Ada@Example.com');

      expect(committeeService.lookupMemberNames).toHaveBeenCalledExactlyOnceWith('committee-1', ['Ada@Example.com']);
      expect(query('import-members-dialog')?.getAttribute('data-dd-privacy')).toBe('mask');
      await answer(0);

      await paste(' '.repeat(MEMBER_IMPORT_PASTE_MAX_CHARS + 1));

      expect(component.fileErrors()[0]).toContain('too long');
    });

    it('accepts up to the paste cap and refuses more', async () => {
      await setupPaste();
      await paste(emails(MEMBER_IMPORT_PASTE_MAX_EMAILS + 1));

      expect(component.fileErrors()[0]).toContain('more than');
      expect(component.rows()).toEqual([]);
      expect(committeeService.lookupMemberNames).not.toHaveBeenCalled();
    });

    it('sends a group that needs a company to the CSV import instead', async () => {
      await setupPaste(VOTING_GROUP);
      await render();

      expect(query('import-members-paste-unavailable')).not.toBeNull();
      expect(query('import-members-paste-input')).toBeNull();
    });
  });

  describe('tabs (#7154)', () => {
    const tab = (value: 'csv' | 'paste'): HTMLButtonElement => query(`ui-tab-${value}`) as HTMLButtonElement;

    async function choose(value: 'csv' | 'paste'): Promise<void> {
      tab(value).click();
      await render();
    }

    it('offers Upload CSV and Paste emails, opening on Upload CSV', async () => {
      await setup();
      await render();

      expect([tab('csv').textContent?.trim(), tab('paste').textContent?.trim()]).toEqual(['Upload CSV', 'Paste emails']);
      expect(tab('csv').getAttribute('aria-selected')).toBe('true');
      expect(fixture.nativeElement.querySelector('lfx-file-upload')).not.toBeNull();
      expect(query('import-members-paste')).toBeNull();

      await choose('paste');
      expect(fixture.nativeElement.querySelector('[data-test="import-members-paste-input"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('lfx-file-upload')).toBeNull();
    });

    it("keeps each tab's preview when switching", async () => {
      await setup();
      committeeService.lookupMemberNames.mockReturnValue(of({ results: [] }));
      await uploadMembers('csv.person@example.com');
      await render();

      await choose('paste');
      expect(component.rows()).toEqual([]);
      component.pasteForm.controls.emails.setValue('Pat Sample <pasted.person@example.com>');
      component.previewPaste();
      await render();

      await choose('csv');
      expect(component.rows().map((row) => row.email)).toEqual(['csv.person@example.com']);
      expect(component.fileName()).toBe('members.csv');
      await choose('paste');
      expect(component.rows().map((row) => row.email)).toEqual(['pasted.person@example.com']);
      expect(component.fileName()).toBeNull();
    });

    it('locks the other tab while names are looked up', async () => {
      await setup(OPEN_GROUP, [], [], false, 'paste');
      component.pasteForm.controls.emails.setValue('ada@example.com');
      component.previewPaste();
      await render();

      expect(tab('csv').getAttribute('aria-disabled')).toBe('true');
      component.selectTab('csv');
      expect(component.mode()).toBe('paste');
    });

    it('previews a list handed over from Add Member at once, filling only what the text left blank', async () => {
      const lookup = new Subject<CommitteeMemberNameLookupResponse>();
      await setup(OPEN_GROUP, [], [], false, 'paste', {
        text: 'ada@example.com\nGrace Typed <grace@example.com>',
        names: {
          'ada@example.com': { first_name: 'Ada', last_name: 'Example' },
          'grace@example.com': { first_name: 'Other', last_name: 'Name' },
        },
        role: 'Chair',
      });
      await render();

      expect(tab('paste').getAttribute('aria-selected')).toBe('true');
      expect(component.rows().map((row) => [row.status, row.payload?.first_name, row.payload?.last_name, row.payload?.role?.name])).toEqual([
        ['ready', 'Ada', 'Example', 'Chair'],
        ['ready', 'Grace', 'Typed', 'Chair'],
      ]);
      expect(committeeService.lookupMemberNames).not.toHaveBeenCalled();
      expect(component.form.controls.send_notification.value).toBe(false);
      lookup.complete();
    });

    it('keeps the paste labels when a pasted run is reopened', async () => {
      await setup(OPEN_GROUP, [], [], false, 'paste', { text: 'Ada Example <ada@example.com>' });
      component.startImport();
      await render();
      await reattach();
      await render();

      expect(component.mode()).toBe('paste');
      expect(query('import-members-tabs')).toBeNull();
    });
  });
});
