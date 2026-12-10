// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Members tab entry points for adding people, including the CSV import (GH-3849) and its retained
// progress/report banner (#5731). Synthetic data only.

import { HttpErrorResponse, HttpParams } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { CommitteeMemberVisibility } from '@lfx-one/shared/enums';
import {
  Committee,
  CommitteeEngagementResponse,
  CommitteeInvite,
  CommitteeMember,
  MemberImportRunSummary,
  MemberImportSettlement,
} from '@lfx-one/shared/interfaces';
import { CommitteeMemberImportDialogService } from '@services/committee-member-import-dialog.service';
import { CommitteeMemberImportService } from '@services/committee-member-import.service';
import { CommitteeService } from '@services/committee.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AddMemberDialogComponent } from '../add-member-dialog/add-member-dialog.component';
import { CommitteeMembersComponent } from './committee-members.component';

const WRITER_GROUP = { uid: 'committee-1', name: 'Docs Working Group', writer: true, member_visibility: 'basic_profile' } as Committee;
const MEMBERS = [{ uid: 'member-1', email: 'ada@example.com', first_name: 'Ada', last_name: 'Example' }] as CommitteeMember[];
const INVITES = [{ uid: 'invite-1', invitee_email: 'grace@example.com', status: 'pending' }] as CommitteeInvite[];

function importSummary(patch: Partial<MemberImportRunSummary> = {}): MemberImportRunSummary {
  return {
    committeeUid: WRITER_GROUP.uid,
    committeeName: WRITER_GROUP.name,
    runId: 'member-import-1',
    attempt: 1,
    phase: 'importing',
    batchTotal: 30,
    batchSettled: 25,
    added: 25,
    failed: 0,
    unknown: 0,
    notSubmitted: 0,
    retryable: 0,
    stopReason: null,
    manualStopRequested: false,
    baselineMemberCount: 1,
    reconciliationTarget: 26,
    ...patch,
  };
}

describe('CommitteeMembersComponent add-people actions', () => {
  let fixture: ComponentFixture<CommitteeMembersComponent>;
  let component: CommitteeMembersComponent;
  let dialogClose: Subject<unknown>;
  let dialogService: { open: ReturnType<typeof vi.fn> };
  let committeeService: {
    getCommitteeMembers: ReturnType<typeof vi.fn>;
    getCommitteeInvites: ReturnType<typeof vi.fn>;
    createCommitteeInvite: ReturnType<typeof vi.fn>;
  };
  let refreshes: number;
  let importDialog: { openNew: ReturnType<typeof vi.fn>; openRun: ReturnType<typeof vi.fn> };
  let summaries: ReturnType<typeof signal<ReadonlyMap<string, MemberImportRunSummary>>>;
  let settlements: Subject<MemberImportSettlement>;
  let importService: {
    viewerSubject: ReturnType<typeof signal<string | null>>;
    getSummary: (uid: string) => MemberImportRunSummary | undefined;
    settlements$: Subject<MemberImportSettlement>;
    dismiss: ReturnType<typeof vi.fn>;
  };

  function settle(summary: MemberImportRunSummary): void {
    const report = { ...summary, phase: 'settled' as const };
    summaries.update((runs) => new Map(runs).set(report.committeeUid, report));
    settlements.next({ key: `${summary.runId}:${summary.attempt}`, summary: report });
  }

  async function setRetained(summary: MemberImportRunSummary | null): Promise<void> {
    summaries.set(summary ? new Map([[summary.committeeUid, summary]]) : new Map());
    await fixture.whenStable();
  }

  async function setup(committee: Committee | null, inputs: Record<string, unknown> = {}): Promise<void> {
    dialogClose = new Subject<unknown>();
    dialogService = { open: vi.fn(() => ({ onClose: dialogClose })) };
    importDialog = { openNew: vi.fn(), openRun: vi.fn() };
    summaries = signal<ReadonlyMap<string, MemberImportRunSummary>>(new Map());
    settlements = new Subject<MemberImportSettlement>();
    importService = {
      viewerSubject: signal<string | null>('synthetic-manager'),
      getSummary: (uid) => summaries().get(uid),
      settlements$: settlements,
      dismiss: vi.fn(),
    };
    committeeService = {
      getCommitteeMembers: vi.fn().mockReturnValue(of(MEMBERS)),
      getCommitteeInvites: vi.fn().mockReturnValue(of(INVITES)),
      createCommitteeInvite: vi.fn().mockReturnValue(of({})),
    };

    await TestBed.configureTestingModule({
      imports: [CommitteeMembersComponent],
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: CommitteeService, useValue: committeeService },
        { provide: CommitteeMemberImportDialogService, useValue: importDialog },
        { provide: CommitteeMemberImportService, useValue: importService },
      ],
    })
      .overrideComponent(CommitteeMembersComponent, {
        set: { providers: [ConfirmationService, { provide: DialogService, useValue: dialogService }] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(CommitteeMembersComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('committee', committee);
    fixture.componentRef.setInput('members', MEMBERS);
    fixture.componentRef.setInput('membersLoading', false);
    fixture.componentRef.setInput('membersReady', true);
    fixture.componentRef.setInput('invites', INVITES);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    refreshes = 0;
    component.refresh.subscribe(() => refreshes++);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function query(testId: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  }

  function expectManagerToolbar(): void {
    const toolbar = query('members-toolbar');
    const actions = query('members-toolbar-actions');
    expect(toolbar).not.toBeNull();
    expect(actions?.parentElement).toBe(toolbar);
    expect(Array.from(actions!.children).map((child) => child.getAttribute('data-testid'))).toEqual(['add-member-btn', 'import-members-csv-btn']);
    for (const testId of ['add-member-btn', 'import-members-csv-btn']) {
      expect(fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"]`)).toHaveLength(1);
      expect(query(testId)?.closest('[data-testid="members-search-filters"]')).toBeNull();
    }
    expect(query('import-members-csv-btn')?.textContent).toContain('Import Members');
    expect(query('import-members-csv-btn')?.textContent).not.toContain('CSV');
    expect(query('invite-member-btn')).toBeNull();
  }

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  describe('as a group manager', () => {
    beforeEach(async () => setup(WRITER_GROUP));

    it('places member pills and Add then Import in the toolbar above search filters', () => {
      expectManagerToolbar();
      const toolbar = query('members-toolbar')!;
      expect(query('members-filter-chips')?.parentElement).toBe(toolbar);
      expect(toolbar.firstElementChild).toBe(query('members-filter-chips'));
      expect(toolbar.nextElementSibling).toBe(query('members-search-filters'));
      expect(query('members-search-filters')?.querySelector('lfx-input-text')).not.toBeNull();
      expect(query('members-search-filters')?.querySelectorAll('lfx-select')).toHaveLength(3);
    });

    it('retains the single action pair on Pending without chips, engagement, or an empty search row', async () => {
      fixture.componentRef.setInput('engagementEnabled', true);
      fixture.componentRef.setInput('engagementAccessible', true);
      component.onTabChange('pending');
      await fixture.whenStable();

      expectManagerToolbar();
      expect(query('members-tab-bar')).not.toBeNull();
      expect(query('members-filter-chips')).toBeNull();
      expect(query('members-engagement-controls')).toBeNull();
      expect(query('members-search-filters')).toBeNull();
    });

    it('restores the All toolbar and filters when pending invitations disappear', async () => {
      component.onTabChange('pending');
      await fixture.whenStable();
      fixture.componentRef.setInput('invites', []);
      await fixture.whenStable();

      expect(component.activeTab()).toBe('all');
      expectManagerToolbar();
      expect(query('members-tab-bar')).toBeNull();
      expect(query('members-filter-chips')).not.toBeNull();
      expect(query('members-search-filters')).not.toBeNull();
    });

    it('disables only Import while invitations load with a ready roster', async () => {
      fixture.componentRef.setInput('invitesLoading', true);
      await fixture.whenStable();

      expect((query('import-members-csv-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
      expect((query('add-member-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(false);
    });

    it('opens a new preview through the shared opener with the complete group snapshot', () => {
      query('import-members-csv-btn')?.querySelector('button')?.click();

      expect(importDialog.openNew).toHaveBeenCalledExactlyOnceWith({ committee: WRITER_GROUP, existingMembers: MEMBERS, existingInvites: INVITES });
      expect(importDialog.openRun).not.toHaveBeenCalled();
      expect(dialogService.open).not.toHaveBeenCalled();
    });

    it.each(['membersLoading', 'invitesLoading'])('waits for %s before opening with the current group snapshot', async (loadingInput) => {
      fixture.componentRef.setInput('committee', { ...WRITER_GROUP, uid: 'committee-2' });
      fixture.componentRef.setInput(loadingInput, true);
      await fixture.whenStable();

      const button = query('import-members-csv-btn')?.querySelector('button') as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      button.click();
      component.openImportMembersDialog();
      expect(importDialog.openNew).not.toHaveBeenCalled();

      const members = [{ uid: 'member-2', email: 'lin@example.com' }] as CommitteeMember[];
      const invites = [{ uid: 'invite-2', invitee_email: 'new@example.com', status: 'pending' }] as CommitteeInvite[];
      fixture.componentRef.setInput('members', members);
      fixture.componentRef.setInput('invites', invites);
      fixture.componentRef.setInput(loadingInput, false);
      await fixture.whenStable();
      committeeService.getCommitteeMembers.mockReturnValue(of(members));
      committeeService.getCommitteeInvites.mockReturnValue(of(invites));

      expect(button.disabled).toBe(false);
      button.click();
      expect(importDialog.openNew).toHaveBeenCalledExactlyOnceWith({ committee: component.committee(), existingMembers: members, existingInvites: invites });
    });

    describe('retained import', () => {
      it.each([
        ['importing', {}, 'Importing members from CSV: 25 of 30 processed.', 'View progress', 'View import progress'],
        [
          'automatic wait',
          { phase: 'paused' },
          "Importing members from CSV: 25 of 30 processed. Waiting for the service. We'll retry automatically.",
          'View progress',
          'View import progress',
        ],
        ['stopping', { phase: 'stopping' }, 'Stopping the CSV import after the current batch: 25 of 30 processed.', 'View progress', 'View import progress'],
        [
          'settled with problems',
          { phase: 'settled', added: 25, failed: 2, unknown: 1, notSubmitted: 2, stopReason: 'You stopped the import.' },
          'CSV import stopped: 25 added, 2 failed, 1 outcome unknown, 2 not yet submitted.',
          'View report',
          'View import report',
        ],
        ['settled cleanly', { phase: 'settled', added: 30 }, 'CSV import finished: 30 added.', 'View report', 'View import report'],
      ] as const)('shows a %s banner with actual counts and a contextual toolbar entry', async (_label, patch, message, view, toolbar) => {
        const summary = importSummary(patch as Partial<MemberImportRunSummary>);
        await setRetained(summary);

        expect(query('committee-members-import-banner-message')?.textContent).toContain(message);
        expect(query('committee-members-import-banner-message')?.textContent).not.toContain('paused');
        expect(query('committee-members-import-banner-spinner') !== null).toBe(summary.phase !== 'settled');
        expect(query('committee-members-import-banner-message')?.getAttribute('role')).toBe('status');
        expect(query('committee-members-import-banner-view')?.textContent).toContain(view);
        expect(query('committee-members-import-banner-dismiss') !== null).toBe(summary.phase === 'settled');
        expect(query('import-members-csv-btn')?.textContent).toContain(toolbar);
        // Unrelated actions stay usable.
        expect((query('add-member-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(false);
        expect(query('members-search-filters')).not.toBeNull();
      });

      it('reopens the retained run from the banner and toolbar instead of loading snapshots for a second import', async () => {
        await setRetained(importSummary());
        fixture.componentRef.setInput('membersLoading', true);
        await fixture.whenStable();

        const toolbar = query('import-members-csv-btn')?.querySelector('button') as HTMLButtonElement;
        expect(toolbar.disabled).toBe(false);
        toolbar.click();
        query('committee-members-import-banner-view')?.querySelector('button')?.click();

        expect(importDialog.openRun).toHaveBeenCalledTimes(2);
        expect(importDialog.openRun).toHaveBeenCalledWith(WRITER_GROUP.uid);
        expect(importDialog.openNew).not.toHaveBeenCalled();
        expect(committeeService.getCommitteeMembers).not.toHaveBeenCalled();
      });

      it("shows only the shown group's run and restores the import action after switching groups", async () => {
        await setRetained(importSummary());
        fixture.componentRef.setInput('committee', { ...WRITER_GROUP, uid: 'committee-2' });
        await fixture.whenStable();

        expect(query('committee-members-import-banner')).toBeNull();
        expect(query('import-members-csv-btn')?.textContent).toContain('Import Members');
      });

      it.each([{ failed: 2 }, { manualStopRequested: true }, { failed: 0 }])('does not promise new members for a zero-addition report (%j)', async (patch) => {
        await setRetained(importSummary({ ...patch, phase: 'settled', added: 0, reconciliationTarget: 1 }));
        expect(query('committee-members-import-banner-message')?.textContent).not.toContain('New members may take a moment to appear.');
        expect(query('committee-members-import-banner-message')?.textContent).not.toContain('keep this tab open');
      });

      it('dismisses a clean report directly', async () => {
        await setRetained(importSummary({ phase: 'settled' }));
        query('committee-members-import-banner-dismiss')?.querySelector('button')?.click();

        expect(importService.dismiss).toHaveBeenCalledExactlyOnceWith(WRITER_GROUP.uid);
      });

      it.each([
        { retryable: 1, unknown: 1 }, // One unknown row can also be retryable.
        { retryable: 0, unknown: 1 },
        { retryable: 1, unknown: 0 },
      ])('warns before dismissing unresolved rows (%j), and never dismisses an active run', async (counts) => {
        const confirm = vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm');
        await setRetained(importSummary({ phase: 'settled', ...counts }));
        component.dismissImportReport();

        expect(importService.dismiss).not.toHaveBeenCalled();
        const request = confirm.mock.calls[0][0];
        expect(request.message).toContain('Some rows have not been confirmed as added.');
        expect(request.message).toContain('Members already added stay in the group.');
        request.accept?.();
        expect(importService.dismiss).toHaveBeenCalledExactlyOnceWith(WRITER_GROUP.uid);

        await setRetained(importSummary());
        component.dismissImportReport();
        expect(importService.dismiss).toHaveBeenCalledTimes(1);
      });
    });

    describe('settlement refresh', () => {
      beforeEach(() => vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] }));

      it('refreshes and polls until the roster reaches the retained target, without a toast of its own', () => {
        const toast = vi.spyOn(TestBed.inject(MessageService), 'add');
        committeeService.getCommitteeMembers.mockReturnValue(of([...MEMBERS, { uid: 'member-2' }, { uid: 'member-3' }]));
        settle(importSummary({ added: 2, reconciliationTarget: 3 }));

        expect(refreshes).toBe(1);
        vi.advanceTimersByTime(400);
        expect(committeeService.getCommitteeMembers).toHaveBeenCalledWith('committee-1');
        expect(refreshes).toBe(2);
        vi.advanceTimersByTime(3000);
        expect(committeeService.getCommitteeMembers).toHaveBeenCalledTimes(1);
        expect(toast).not.toHaveBeenCalled();
      });

      it('reconciles a retained report after remounting and waits for the roster to be ready', async () => {
        fixture.destroy();
        settle(importSummary({ added: 2, reconciliationTarget: 3 }));
        fixture = TestBed.createComponent(CommitteeMembersComponent);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('committee', WRITER_GROUP);
        fixture.componentRef.setInput('members', MEMBERS);
        fixture.componentRef.setInput('membersLoading', true);
        component.refresh.subscribe(() => refreshes++);
        await fixture.whenStable();
        expect(refreshes).toBe(0);
        fixture.componentRef.setInput('membersLoading', false);
        fixture.componentRef.setInput('membersReady', true);
        await fixture.whenStable();
        expect(refreshes).toBe(1);
        vi.advanceTimersByTime(10_000);
        expect(committeeService.getCommitteeMembers).toHaveBeenCalledTimes(6);
        expect(refreshes).toBe(2);
        fixture.componentRef.setInput('members', [...MEMBERS]);
        await fixture.whenStable();
        vi.advanceTimersByTime(10_000);
        expect(committeeService.getCommitteeMembers).toHaveBeenCalledTimes(6);
      });

      it('cancels retained-report polling when navigating to another group', async () => {
        settle(importSummary({ added: 2, reconciliationTarget: 3 }));
        vi.advanceTimersByTime(400);
        expect(committeeService.getCommitteeMembers).toHaveBeenCalledTimes(1);
        fixture.componentRef.setInput('committee', { ...WRITER_GROUP, uid: 'committee-2' });
        await fixture.whenStable();
        vi.advanceTimersByTime(10_000);
        expect(committeeService.getCommitteeMembers).toHaveBeenCalledTimes(1);
        expect(refreshes).toBe(1);
      });

      it('refreshes once without polling when the roster already reaches the target after a remount or retry', async () => {
        // Earlier additions are already in the roster: the retained target, not roster + added, decides.
        fixture.componentRef.setInput('members', [...MEMBERS, { uid: 'member-2' }, { uid: 'member-3' }]);
        await fixture.whenStable();
        settle(importSummary({ attempt: 2, added: 2, baselineMemberCount: 1, reconciliationTarget: 3 }));
        vi.advanceTimersByTime(3000);

        expect(refreshes).toBe(1);
        expect(committeeService.getCommitteeMembers).not.toHaveBeenCalled();
      });

      it('stops polling at the bound without inventing success', () => {
        settle(importSummary({ added: 5, reconciliationTarget: 6 }));
        vi.advanceTimersByTime(10_000);

        expect(committeeService.getCommitteeMembers).toHaveBeenCalledTimes(6);
        expect(refreshes).toBe(2);
      });

      it('logs only status on repeated roster failures and stops at the retry bound', () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        committeeService.getCommitteeMembers.mockReturnValue(
          throwError(() => new HttpErrorResponse({ status: 503, error: { message: 'private@example.com' } }))
        );
        settle(importSummary({ added: 2, reconciliationTarget: 3 }));
        vi.advanceTimersByTime(10_000);
        expect(committeeService.getCommitteeMembers).toHaveBeenCalledTimes(6);
        expect(refreshes).toBe(2);
        expect(log).toHaveBeenCalledTimes(6);
        expect(log.mock.calls).toEqual(Array.from({ length: 6 }, () => ['Failed to refetch members after CSV import', { status: 503 }]));
        log.mockRestore();
      });

      it('refreshes without polling when nothing was confirmed as added', () => {
        settle(importSummary({ added: 0, unknown: 2, reconciliationTarget: 1 }));
        vi.advanceTimersByTime(3000);

        expect(refreshes).toBe(1);
        expect(committeeService.getCommitteeMembers).not.toHaveBeenCalled();
      });

      it('ignores settlements for another group and after the host is destroyed', () => {
        settle(importSummary({ committeeUid: 'committee-2' }));
        expect(refreshes).toBe(0);

        fixture.destroy();
        expect(settlements.observed).toBe(false);
        settle(importSummary());
        vi.advanceTimersByTime(3000);
        expect(refreshes).toBe(0);
      });
    });

    it.each([{ membersReady: false }, { membersError: true }, { membersLoading: true }])(
      'blocks direct Add and Import calls while roster is unavailable: %j',
      async (inputs) => {
        for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
        await fixture.whenStable();
        expect((query('add-member-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
        expect((query('import-members-csv-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
        component.openAddMemberDialog();
        component.openImportMembersDialog();
        expect(dialogService.open).not.toHaveBeenCalled();
        expect(importDialog.openNew).not.toHaveBeenCalled();
        expect(committeeService.getCommitteeMembers).not.toHaveBeenCalled();
      }
    );

    it('keeps a persistent roster alert with pending invitations and emits Retry', async () => {
      fixture.componentRef.setInput('membersError', true);
      fixture.componentRef.setInput('membersReady', false);
      const retry = vi.fn();
      component.retryMembers.subscribe(retry);
      await fixture.whenStable();
      expect(query('committee-members-load-error')?.getAttribute('role')).toBe('alert');
      expect(query('committee-members-load-error')?.textContent).toContain('complete member list');
      query('committee-members-load-retry')?.querySelector('button')?.click();
      expect(retry).toHaveBeenCalledTimes(1);
    });

    it('does not present failure as an empty roster, and restores empty-success actions', async () => {
      fixture.componentRef.setInput('members', []);
      fixture.componentRef.setInput('invites', []);
      fixture.componentRef.setInput('membersError', true);
      fixture.componentRef.setInput('membersReady', false);
      await fixture.whenStable();
      expect(fixture.nativeElement.textContent).not.toContain('No members found');
      expect(fixture.nativeElement.textContent).not.toContain('Add the first member');
      fixture.componentRef.setInput('membersError', false);
      fixture.componentRef.setInput('membersReady', true);
      await fixture.whenStable();
      expect(query('committee-members-load-error')).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('No members found');
      expect(fixture.nativeElement.textContent).toContain('Add the first member');
      expect((query('add-member-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(false);
      expect((query('import-members-csv-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(false);
      expectManagerToolbar();
    });

    it('keeps Add Member opening the existing direct-add dialog', () => {
      query('add-member-btn')?.querySelector('button')?.click();
      expect(dialogService.open).toHaveBeenCalledWith(
        AddMemberDialogComponent,
        expect.objectContaining({ data: expect.objectContaining({ mode: 'direct-add' }) })
      );
    });

    it('waits for both fresh snapshots, disables duplicate opens, and uses fetched rather than fallback arrays', async () => {
      const members = new Subject<CommitteeMember[]>();
      const invites = new Subject<CommitteeInvite[]>();
      committeeService.getCommitteeMembers.mockReturnValue(members);
      committeeService.getCommitteeInvites.mockReturnValue(invites);
      fixture.componentRef.setInput('members', []);
      fixture.componentRef.setInput('invites', []);
      component.openImportMembersDialog();
      await fixture.whenStable();
      expect((query('import-members-csv-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
      expect((query('add-member-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(false);
      component.openImportMembersDialog();
      expect(committeeService.getCommitteeMembers).toHaveBeenCalledExactlyOnceWith(WRITER_GROUP.uid, expect.any(HttpParams));
      expect(committeeService.getCommitteeInvites).toHaveBeenCalledExactlyOnceWith(WRITER_GROUP.uid, expect.any(HttpParams));
      expect(committeeService.getCommitteeMembers.mock.calls[0][1].get('require_complete')).toBe('true');
      expect(committeeService.getCommitteeInvites.mock.calls[0][1].get('require_complete')).toBe('true');
      members.next(MEMBERS);
      members.complete();
      expect(importDialog.openNew).not.toHaveBeenCalled();
      invites.next(INVITES);
      invites.complete();
      expect(importDialog.openNew.mock.calls[0][0]).toEqual({ committee: WRITER_GROUP, existingMembers: MEMBERS, existingInvites: INVITES });
      expect(component.importSnapshotsLoading()).toBe(false);
    });

    it.each(['members', 'invites'])('blocks import if the fresh %s snapshot fails and permits retry', async (failedSnapshot) => {
      const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        const response = new Subject<CommitteeMember[] & CommitteeInvite[]>();
        const method = failedSnapshot === 'members' ? 'getCommitteeMembers' : 'getCommitteeInvites';
        committeeService[method].mockReturnValue(response);
        fixture.componentRef.setInput('members', []);
        fixture.componentRef.setInput('invites', []);
        component.openImportMembersDialog();
        response.error({ status: 503, error: { message: 'private@example.com' } });
        expect(importDialog.openNew).not.toHaveBeenCalled();
        expect(component.importSnapshotsLoading()).toBe(false);
        expect(errorLog).toHaveBeenCalledExactlyOnceWith('Failed to load CSV import snapshots', { status: 503 });
        committeeService.getCommitteeMembers.mockReturnValue(of(MEMBERS));
        committeeService.getCommitteeInvites.mockReturnValue(of(INVITES));
        component.openImportMembersDialog();
        expect(importDialog.openNew).toHaveBeenCalledTimes(1);
      } finally {
        errorLog.mockRestore();
      }
    });

    it.each(['navigation', 'lost access', 'destruction'])('does not open from a late snapshot after %s', async (change) => {
      const response = new Subject<CommitteeInvite[]>();
      committeeService.getCommitteeInvites.mockReturnValue(response);
      component.openImportMembersDialog();
      if (change === 'destruction') {
        fixture.destroy();
        expect(response.observed).toBe(false);
      } else {
        fixture.componentRef.setInput('committee', {
          ...WRITER_GROUP,
          uid: change === 'navigation' ? 'committee-2' : WRITER_GROUP.uid,
          writer: change !== 'lost access',
        });
      }
      response.next(INVITES);
      response.complete();
      expect(importDialog.openNew).not.toHaveBeenCalled();
    });
  });

  it('hides the import from members who can only send invitations', async () => {
    await setup({ ...WRITER_GROUP, writer: false }, { canSendMemberInvites: true });

    expect(query('invite-member-btn')).not.toBeNull();
    expect(query('import-members-csv-btn')).toBeNull();
    expect(query('add-member-btn')).toBeNull();
    expect(query('members-toolbar-actions')).toBeNull();
    expect(query('invite-member-btn')?.closest('[data-testid="members-search-filters"]')).toBe(query('members-search-filters'));
    component.openImportMembersDialog();
    expect(importDialog.openNew).not.toHaveBeenCalled();
  });

  it("never shows a retained import's details or reopen action to a member who cannot manage the group", async () => {
    await setup({ ...WRITER_GROUP, writer: false });
    summaries.set(new Map([[WRITER_GROUP.uid, importSummary({ phase: 'settled' })]]));
    await fixture.whenStable();

    expect(query('committee-members-import-banner')).toBeNull();
    component.openImportMembersDialog();
    component.dismissImportReport();
    expect(importDialog.openRun).not.toHaveBeenCalled();
    expect(importService.dismiss).not.toHaveBeenCalled();
  });

  it('hides every add action from read-only viewers', async () => {
    await setup({ ...WRITER_GROUP, writer: false });

    expect(query('add-member-btn')).toBeNull();
    expect(query('import-members-csv-btn')).toBeNull();
    expect(query('invite-member-btn')).toBeNull();
    expect(query('members-toolbar-actions')).toBeNull();
  });

  it('preserves the hidden-roster invitation flow without exposing the toolbar', async () => {
    await setup({ ...WRITER_GROUP, writer: false, member_visibility: CommitteeMemberVisibility.HIDDEN }, { canSendMemberInvites: true });

    expect(query('members-invite-only')).not.toBeNull();
    expect(query('members-toolbar')).toBeNull();
    expect(query('add-member-btn')).toBeNull();
    expect(query('import-members-csv-btn')).toBeNull();
    query('invite-member-btn')?.querySelector('button')?.click();
    expect(dialogService.open).toHaveBeenCalledWith(AddMemberDialogComponent, expect.objectContaining({ header: 'Invite Someone' }));
  });

  it.each([
    { engagementEnabled: false, engagementAccessible: false },
    { engagementEnabled: false, engagementAccessible: true },
    { engagementEnabled: true, engagementAccessible: false },
  ])('hides engagement controls unless both gates allow access: %j', async (inputs) => {
    await setup(WRITER_GROUP, inputs);

    expect(query('members-engagement-controls')).toBeNull();
    expectManagerToolbar();
  });

  it('keeps allowed engagement controls in a separate row between the toolbar and search', async () => {
    await setup(WRITER_GROUP, {
      engagementEnabled: true,
      engagementAccessible: true,
      engagement: {
        members: [],
        summary: { attendance_rate: 0, active_count: 0, eligible_count: 0, total_count: 0, at_risk_count: 0 },
        computed_at: null,
        data_available: true,
        data_source: 'mock',
      } satisfies CommitteeEngagementResponse,
    });

    const controls = query('members-engagement-controls')!;
    expect(query('members-toolbar')?.nextElementSibling).toBe(controls);
    expect(controls.nextElementSibling).toBe(query('members-search-filters'));
    expect(controls.querySelector('lfx-filter-pills')).not.toBeNull();
    expect(query('members-engagement-mock-tag')?.textContent).toContain('Sample data');
    expect(query('members-engagement-freshness')?.textContent).toBe(component.engagementFreshnessLabel());
    expectManagerToolbar();
  });
  describe('invitation expiry and resend', () => {
    const EXPIRED = {
      uid: 'invite-expired',
      invitee_email: 'expired.invitee@example.com',
      status: 'pending',
      expires_at: '2020-01-01T00:00:00Z',
    } as CommitteeInvite;
    const LIVE = { uid: 'invite-live', invitee_email: 'live.invitee@example.com', status: 'pending', expires_at: '2999-01-01T00:00:00Z' } as CommitteeInvite;
    const LEGACY = { uid: 'invite-legacy', invitee_email: 'legacy.invitee@example.com', status: 'pending' } as CommitteeInvite;
    let messageService: MessageService;

    async function openPending(invites: CommitteeInvite[]): Promise<void> {
      await setup(WRITER_GROUP, { invites });
      messageService = TestBed.inject(MessageService);
      component.onTabChange('pending');
      await fixture.whenStable();
    }

    function menuLabels(invite: CommitteeInvite): string[] {
      component.toggleInviteActionMenu(new Event('click'), invite, { toggle: vi.fn() } as never);
      return component.inviteActionMenuItems.map((item) => item.label as string);
    }

    it('shows an expired tag and the expired date only for an invite past its expiry', async () => {
      await openPending([EXPIRED]);

      expect(query('invite-expired-tag')).not.toBeNull();
      expect(query('invite-expiry')?.textContent).toContain('Expired');
    });

    it('shows when a live invite expires and no expired tag', async () => {
      await openPending([LIVE]);

      expect(query('invite-expired-tag')).toBeNull();
      expect(query('invite-expiry')?.textContent).toContain('Expires');
    });

    it('flips a live invite to expired when its expiry passes while the tab stays open', async () => {
      // Only the clock and intervals are faked, so the async setup still resolves.
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
      await openPending([{ ...LIVE, expires_at: '2030-01-01T00:00:30Z' }]);
      expect(query('invite-expired-tag')).toBeNull();
      expect(query('invite-expiry')?.textContent).toContain('Expires');

      vi.advanceTimersByTime(60_000);
      await fixture.whenStable();

      expect(query('invite-expired-tag')).not.toBeNull();
      expect(query('invite-expiry')?.textContent).toContain('Expired');
    });

    it('says there is no expiration for a legacy invite without expires_at', async () => {
      await openPending([LEGACY]);

      expect(query('invite-expired-tag')).toBeNull();
      expect(query('invite-expiry')?.textContent?.trim()).toBe('No expiration');
    });

    it('offers Resend invitation only for an expired invite', async () => {
      await openPending([EXPIRED, LIVE, LEGACY]);

      expect(menuLabels(EXPIRED)).toEqual(['Resend invitation', 'Revoke invitation']);
      expect(menuLabels(LIVE)).toEqual(['Revoke invitation']);
      expect(menuLabels(LEGACY)).toEqual(['Revoke invitation']);
    });

    it('resends with only the email so the stored role and organization are kept, then refreshes', async () => {
      await openPending([EXPIRED]);
      vi.useFakeTimers();
      committeeService.getCommitteeInvites.mockReturnValue(of([{ ...EXPIRED, expires_at: '2999-01-01T00:00:00Z' }]));
      const toast = vi.spyOn(messageService, 'add');

      component.resendInvite(EXPIRED);

      expect(committeeService.createCommitteeInvite).toHaveBeenCalledExactlyOnceWith('committee-1', { invitee_email: 'expired.invitee@example.com' });
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: 'Invitation Sent' }));
      expect(component.resendingInviteUid()).toBeNull();
      vi.advanceTimersByTime(400);
      expect(refreshes).toBeGreaterThan(0);
    });

    it('reports a failed resend and does not poll or refresh', async () => {
      await openPending([EXPIRED]);
      vi.useFakeTimers();
      committeeService.createCommitteeInvite.mockReturnValue(throwError(() => ({ status: 409 })));
      const toast = vi.spyOn(messageService, 'add');
      const invitesCalls = committeeService.getCommitteeInvites.mock.calls.length;
      const refreshesBefore = refreshes;

      component.resendInvite(EXPIRED);
      vi.advanceTimersByTime(3000);

      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Unable to Resend' }));
      expect(component.resendingInviteUid()).toBeNull();
      expect(committeeService.getCommitteeInvites.mock.calls.length).toBe(invitesCalls);
      expect(refreshes).toBe(refreshesBefore);
    });

    it('disables Revoke while a resend is in flight', async () => {
      await openPending([EXPIRED]);
      committeeService.createCommitteeInvite.mockReturnValue(new Subject());

      component.resendInvite(EXPIRED);
      menuLabels(EXPIRED);

      expect(component.inviteActionMenuItems.find((item) => item.label === 'Revoke invitation')?.disabled).toBe(true);
    });

    it('does not poll or refresh another group when the page switches groups before the response', async () => {
      await openPending([EXPIRED]);
      vi.useFakeTimers();
      const created = new Subject<unknown>();
      committeeService.createCommitteeInvite.mockReturnValue(created);

      component.resendInvite(EXPIRED);
      fixture.componentRef.setInput('committee', { ...WRITER_GROUP, uid: 'committee-2' });
      fixture.detectChanges();
      const invitesCalls = committeeService.getCommitteeInvites.mock.calls.length;
      const refreshesBefore = refreshes;
      created.next({});
      created.complete();
      vi.advanceTimersByTime(3000);

      expect(committeeService.getCommitteeInvites.mock.calls.length).toBe(invitesCalls);
      expect(refreshes).toBe(refreshesBefore);
    });

    it('ignores a second resend while one is in flight', async () => {
      await openPending([EXPIRED]);
      committeeService.createCommitteeInvite.mockReturnValue(new Subject());

      component.resendInvite(EXPIRED);
      component.resendInvite(EXPIRED);

      expect(committeeService.createCommitteeInvite).toHaveBeenCalledTimes(1);
      expect(component.resendingInviteUid()).toBe('invite-expired');
    });
  });

  describe('column sorting', () => {
    const SORT_MEMBERS = [
      { uid: 'member-b', email: 'b@example.com', first_name: 'Bea', last_name: 'Sample', organization: { name: 'Example Org A' }, role: { name: 'Lead' } },
      { uid: 'member-a', email: 'a@example.com', first_name: 'Ada', last_name: 'Example', organization: { name: 'Example Org B' }, role: { name: 'Chair' } },
    ] as CommitteeMember[];
    const rowUids = (): string[] => component.tableRows().map((row) => row.data.uid);

    async function setupSorting(committee: Committee, inputs: Record<string, unknown> = {}): Promise<void> {
      await setup(committee, { members: SORT_MEMBERS, ...inputs });
    }

    it('keeps the default order until a header is clicked, then sorts ascending and toggles', async () => {
      await setupSorting({ ...WRITER_GROUP, enable_voting: true });
      expect(rowUids()).toEqual(['member-b', 'member-a', 'invite-1']);
      expect(query('members-sort-name')?.closest('th')?.getAttribute('aria-sort')).toBe('none');

      query('members-sort-name')!.click();
      await fixture.whenStable();
      expect(rowUids()).toEqual(['member-a', 'member-b', 'invite-1']);
      expect(query('members-sort-name')?.closest('th')?.getAttribute('aria-sort')).toBe('ascending');

      query('members-sort-name')!.click();
      await fixture.whenStable();
      expect(rowUids()).toEqual(['member-b', 'member-a', 'invite-1']);
      expect(query('members-sort-name')?.closest('th')?.getAttribute('aria-sort')).toBe('descending');

      query('members-sort-role')!.click();
      await fixture.whenStable();
      expect(rowUids()).toEqual(['member-a', 'member-b', 'invite-1']);
      expect(query('members-sort-role')?.closest('th')?.getAttribute('aria-sort')).toBe('ascending');
      expect(query('members-sort-name')?.closest('th')?.getAttribute('aria-sort')).toBe('none');
    });

    it('sorts the filtered list and returns to the first page', async () => {
      const cy = {
        uid: 'member-c',
        email: 'c@example.com',
        first_name: 'Cy',
        last_name: 'Zed',
        organization: { name: 'Example Org C' },
        role: { name: 'Lead' },
      };
      await setupSorting({ ...WRITER_GROUP, enable_voting: true }, { members: [...SORT_MEMBERS, cy] });
      component.onTablePage({ first: 10 });
      component.filterForm.patchValue({ role: 'Lead' });
      component.toggleSort('organization');
      component.toggleSort('organization');

      expect(component.tableFirst()).toBe(0);
      expect(component.effectiveSort()).toEqual({ field: 'organization', direction: 'desc' });
      expect(rowUids()).toEqual(['member-c', 'member-b']);
    });

    it('offers no sort for hidden columns and ignores a sort on a column that is hidden', async () => {
      await setupSorting({ ...WRITER_GROUP, enable_voting: false }, { isVisitor: true });
      expect(query('members-sort-email')).toBeNull();
      expect(query('members-sort-role')).toBeNull();
      expect(query('members-sort-votingStatus')).toBeNull();

      component.toggleSort('role');
      expect(component.effectiveSort()).toBeNull();
      component.toggleSort('email');
      expect(component.effectiveSort()).toBeNull();
    });
  });

  describe('member data issues (ops#2098)', () => {
    const FLAGGED = [
      ...MEMBERS,
      {
        uid: 'member-2',
        email: 'grace@example.com',
        first_name: 'Grace',
        last_name: 'Example',
        data_issues: ['organization_missing', 'voting_status_missing'],
      },
      { uid: 'member-3', email: 'alan@example.com', first_name: 'Alan', last_name: 'Example', data_issues: ['organization_not_member'] },
    ] as CommitteeMember[];

    it('renders no tags or data-issue filter before committee-service reports data_issues', async () => {
      await setup(WRITER_GROUP, { dataIssuesEnabled: true });

      expect(fixture.nativeElement.querySelector('[data-testid^="member-data-issue"]')).toBeNull();
      expect(query('members-data-issue-filter')).toBeNull();
    });

    it('shows a warning tag per issue and the data-issue filter to managers', async () => {
      await setup(WRITER_GROUP, { members: FLAGGED, dataIssuesEnabled: true });

      expect(query('member-data-issue-member-2-organization_missing')?.textContent).toContain('Member company missing');
      expect(query('member-data-issue-member-2-voting_status_missing')?.textContent).toContain('Voting status not set');
      expect(query('member-data-issue-member-3-organization_not_member')?.textContent).toContain("Company isn't a member company");
      expect(query('member-data-issues-member-1')).toBeNull();
      expect(query('members-data-issue-filter')).not.toBeNull();
    });

    it('renders no tags or data-issue filter while the flag is off, even with data_issues', async () => {
      await setup(WRITER_GROUP, { members: FLAGGED });

      expect(component.memberDataIssues().size).toBe(0);
      expect(fixture.nativeElement.querySelector('[data-testid^="member-data-issue"]')).toBeNull();
      expect(query('members-data-issue-filter')).toBeNull();
    });

    it('ignores the banner request while the flag is off, but still acknowledges it', async () => {
      await setup(WRITER_GROUP, { members: FLAGGED });
      const acknowledged = vi.fn();
      component.needsAttentionFilterApplied.subscribe(acknowledged);

      fixture.componentRef.setInput('applyNeedsAttentionFilter', true);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.filterForm.value.dataIssue).toBeNull();
      expect(acknowledged).toHaveBeenCalledTimes(1);
    });

    it('hides data issues from viewers who cannot manage the group', async () => {
      await setup({ ...WRITER_GROUP, writer: false }, { members: FLAGGED, dataIssuesEnabled: true });

      expect(fixture.nativeElement.querySelector('[data-testid^="member-data-issue"]')).toBeNull();
      expect(query('members-data-issue-filter')).toBeNull();
    });

    it('filters to members that need attention, or to a single issue, and hides invites', async () => {
      await setup(WRITER_GROUP, { members: FLAGGED, dataIssuesEnabled: true });

      component.filterForm.patchValue({ dataIssue: 'needs_attention' });
      expect(component.tableRows().map((row) => row.data.uid)).toEqual(['member-2', 'member-3']);

      component.filterForm.patchValue({ dataIssue: 'organization_not_member' });
      expect(component.tableRows().map((row) => row.data.uid)).toEqual(['member-3']);
    });

    it('drops an active data-issue filter when the flag turns off, restoring the roster', async () => {
      await setup(WRITER_GROUP, { members: FLAGGED, dataIssuesEnabled: true });
      const unfiltered = component.tableRows().map((row) => row.data.uid);
      component.filterForm.patchValue({ dataIssue: 'needs_attention' });
      expect(component.tableRows().map((row) => row.data.uid)).toEqual(['member-2', 'member-3']);

      fixture.componentRef.setInput('dataIssuesEnabled', false);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.dataIssueFilter()).toBeNull();
      expect(component.tableRows().map((row) => row.data.uid)).toEqual(unfiltered);
      expect(query('members-data-issue-filter')).toBeNull();
    });

    it('applies the Needs attention filter when the committee banner asks, then acknowledges', async () => {
      await setup(WRITER_GROUP, { members: FLAGGED, dataIssuesEnabled: true });
      const acknowledged = vi.fn();
      component.needsAttentionFilterApplied.subscribe(acknowledged);
      component.filterForm.patchValue({ role: 'Chair' });
      component.onTablePage({ first: 10 });

      fixture.componentRef.setInput('applyNeedsAttentionFilter', true);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.filterForm.value).toMatchObject({ role: null, dataIssue: 'needs_attention' });
      expect(component.tableRows().map((row) => row.data.uid)).toEqual(['member-2', 'member-3']);
      expect(component.tableFirst()).toBe(0);
      expect(acknowledged).toHaveBeenCalledTimes(1);
    });
  });
});
