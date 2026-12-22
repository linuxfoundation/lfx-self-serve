// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  PROJECT_CLA_ERROR_MESSAGES,
  PROJECT_CLA_PERMISSION_CHECKS,
  PROJECT_ICLA_SEARCH_DEBOUNCE_MS,
  PROJECT_ICLA_SIGNATURE_ERRORS,
  PROJECT_ICLA_SIGNATURES_COPY,
} from '@lfx-one/shared/constants';
import type {
  ProjectClaAccess,
  ProjectClaPermissions,
  ProjectIclaInvalidation,
  ProjectIclaSignature,
  ProjectIclaSignaturePage,
} from '@lfx-one/shared/interfaces';
import { withIclaInvalidated } from '@lfx-one/shared/utils';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, tap, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { invalidateFailureCopy, ProjectIclaSignaturesComponent } from './project-icla-signatures.component';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const GROUP_ID = '00000000-0000-4000-8000-0000000000c1';

/** The real list state without rendering the table; DOM assertions use the full component below. */
@Component({ selector: 'lfx-project-icla-signatures-state-only', template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class StateOnlyIclaSignaturesComponent extends ProjectIclaSignaturesComponent {
  public get view() {
    return {
      status: this.status(),
      rows: this.rows().map((row) => row.signature.signatureId),
      nextKey: this.nextKey(),
      loadMoreFailed: this.loadMoreFailed(),
      canInvalidate: this.canInvalidate(),
    };
  }
  public statusOf(signatureId: string): ProjectIclaSignature | undefined {
    return this.rows().find((row) => row.signature.signatureId === signatureId)?.signature;
  }
  public search(value: string): void {
    this.searchForm.controls.search.setValue(value);
  }
  public more(): void {
    this.loadMore();
  }
  public invalidate(signature: ProjectIclaSignature): void {
    this.onInvalidate(signature);
  }
  public downloadPdfs(): void {
    this.downloadSignedPdfs();
  }
}

function row(id: string, overrides: Partial<ProjectIclaSignature> = {}): ProjectIclaSignature {
  return {
    signatureId: `sig-${id}`,
    userId: `user-${id}`,
    lfUsername: `lf-${id}`,
    githubUsername: `gh-${id}`,
    gitlabUsername: '',
    name: `Contributor ${id}`,
    docusignName: `C. ${id}`,
    email: `contributor-${id}@example.org`,
    signedOn: '2026-03-01T10:00:00Z',
    status: 'active',
    invalidatedAt: null,
    invalidatedBy: null,
    invalidationReason: null,
    ...overrides,
  };
}

function page(signatures: ProjectIclaSignature[], nextKey: string | null = null): ProjectIclaSignaturePage {
  return { projectUid: PROJECT_UID, claGroupId: GROUP_ID, signatures, nextKey };
}

function access(projectSignaturesView: boolean): ProjectClaAccess {
  const permissions = Object.fromEntries(Object.keys(PROJECT_CLA_PERMISSION_CHECKS).map((key) => [key, false])) as ProjectClaPermissions;
  return { projectUid: PROJECT_UID, permissions: { ...permissions, claGroupView: true, projectSignaturesView }, isLfStaff: false };
}

describe('invalidateFailureCopy', () => {
  it.each([
    [400, PROJECT_ICLA_SIGNATURE_ERRORS.invalidateRejected],
    [403, PROJECT_CLA_ERROR_MESSAGES.forbidden],
    [502, PROJECT_CLA_ERROR_MESSAGES.unavailable],
    [0, PROJECT_CLA_ERROR_MESSAGES.unavailable],
  ])('maps a %s to fixed copy', (status, copy) => {
    expect(invalidateFailureCopy(new HttpErrorResponse({ status }))).toBe(copy);
  });

  it('treats a non-HTTP error as unavailable', () => {
    expect(invalidateFailureCopy(new Error('boom'))).toBe(PROJECT_CLA_ERROR_MESSAGES.unavailable);
  });
});

describe('ProjectIclaSignaturesComponent (#6713)', () => {
  let getAccess: ReturnType<typeof vi.fn>;
  let listIclaSignatures: ReturnType<typeof vi.fn>;
  let invalidateIcla: ReturnType<typeof vi.fn>;
  let getIclaSignedPdfs: ReturnType<typeof vi.fn>;
  let openDialog: ReturnType<typeof vi.fn>;
  let addMessage: ReturnType<typeof vi.fn>;
  let dialogClose: Subject<unknown>;
  const impersonating = signal(false);
  const invalidations = signal<ProjectIclaInvalidation[]>([]);
  const inFlight = signal<ReadonlySet<string>>(new Set());

  beforeEach(() => {
    getAccess = vi.fn(() => of(access(true)));
    listIclaSignatures = vi.fn(() => of(page([row('a'), row('b')], 'sig-b')));
    invalidations.set([]);
    inFlight.set(new Set());
    // Stands in for the service's record of confirmed invalidations, which outlives the component.
    invalidateIcla = vi.fn((_projectUid: string, _claGroupId: string, { signatureId }: Pick<ProjectIclaSignature, 'signatureId'>, reason: string) =>
      of(undefined).pipe(tap(() => invalidations.update((list) => [...list, { signatureId, reason, invalidatedAt: '2026-05-01T00:00:00Z' }])))
    );
    getIclaSignedPdfs = vi.fn(() => of({ url: 'https://files.example.org/icla.zip' }));
    dialogClose = new Subject();
    openDialog = vi.fn(() => ({ onClose: dialogClose.asObservable(), close: vi.fn() }));
    addMessage = vi.fn();
    impersonating.set(false);

    TestBed.configureTestingModule({
      providers: [
        {
          provide: ProjectEasyclaService,
          useValue: {
            getAccess,
            listIclaSignatures,
            invalidateIcla,
            getIclaSignedPdfs,
            getIclaSignedDocument: vi.fn(),
            iclaCsvUrl: () => '/csv',
            iclaInvalidationsInFlight: () => inFlight(),
            withIclaInvalidations: (_claGroupId: string, rows: ProjectIclaSignature[]) =>
              invalidations().reduce((list, { signatureId, reason, invalidatedAt }) => withIclaInvalidated(list, signatureId, reason, invalidatedAt), rows),
          },
        },
        { provide: UserService, useValue: { impersonating } },
        { provide: DialogService, useValue: { open: openDialog, dialogComponentRefMap: new Map() } },
        { provide: MessageService, useValue: { add: addMessage } },
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function setInputs<T>(fixture: ComponentFixture<T>, overrides: { iclaEnabled?: boolean; isLfStaff?: boolean } = {}): void {
    fixture.componentRef.setInput('projectUid', PROJECT_UID);
    fixture.componentRef.setInput('claGroupId', GROUP_ID);
    fixture.componentRef.setInput('iclaEnabled', overrides.iclaEnabled ?? true);
    fixture.componentRef.setInput('isLfStaff', overrides.isLfStaff ?? false);
    fixture.detectChanges();
  }

  describe('state', () => {
    const createFixture = (overrides: { iclaEnabled?: boolean; isLfStaff?: boolean } = {}): ComponentFixture<StateOnlyIclaSignaturesComponent> => {
      const fixture = TestBed.createComponent(StateOnlyIclaSignaturesComponent);
      setInputs(fixture, overrides);
      return fixture;
    };
    const create = (overrides: { iclaEnabled?: boolean; isLfStaff?: boolean } = {}): StateOnlyIclaSignaturesComponent =>
      createFixture(overrides).componentInstance;

    it('loads the first page with no search term', () => {
      const list = create();

      expect(listIclaSignatures).toHaveBeenCalledWith(PROJECT_UID, GROUP_ID, { searchTerm: undefined });
      expect(list.view).toMatchObject({ status: 'ready', rows: ['sig-a', 'sig-b'], nextKey: 'sig-b', canInvalidate: true });
    });

    it('reads as no access, without listing, when ACS does not allow viewing signatures', () => {
      getAccess.mockReturnValue(of(access(false)));

      expect(create().view.status).toBe('no-access');
      expect(listIclaSignatures).not.toHaveBeenCalled();
    });

    it('reads a 403 from the list as no access', () => {
      listIclaSignatures.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));

      expect(create().view.status).toBe('no-access');
    });

    it('reads a failed list as unavailable, never as an empty list', () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      listIclaSignatures.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));

      expect(create().view).toMatchObject({ status: 'unavailable', rows: [] });
    });

    it('logs a failed search by status only, so the search term stays out of the console', () => {
      vi.useFakeTimers();
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const list = create();
      listIclaSignatures.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 502, url: '/api/signatures?searchTerm=contributor-z%40example.org' }))
      );

      list.search('contributor-z@example.org');
      vi.advanceTimersByTime(PROJECT_ICLA_SEARCH_DEBOUNCE_MS);

      expect(consoleError).toHaveBeenCalledWith('Failed to load ICLA signatures:', 502);
    });

    it('does not ask EasyCLA when the CLA Group has no Individual CLA', () => {
      create({ iclaEnabled: false });

      expect(listIclaSignatures).not.toHaveBeenCalled();
    });

    it('appends the next page and keeps the rows already loaded', () => {
      const list = create();
      listIclaSignatures.mockReturnValue(of(page([row('b'), row('c')], null)));

      list.more();

      expect(listIclaSignatures).toHaveBeenLastCalledWith(PROJECT_UID, GROUP_ID, { searchTerm: undefined, nextKey: 'sig-b' });
      expect(list.view).toMatchObject({ rows: ['sig-a', 'sig-b', 'sig-c'], nextKey: null });
    });

    it('keeps the loaded rows and offers Load more again when the next page fails', () => {
      const list = create();
      listIclaSignatures.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));

      list.more();

      expect(list.view).toMatchObject({ status: 'ready', rows: ['sig-a', 'sig-b'], nextKey: 'sig-b', loadMoreFailed: true });
    });

    it('starts a search from its first page after the typing pause', () => {
      vi.useFakeTimers();
      const list = create();
      listIclaSignatures.mockReturnValue(of(page([row('z')], null)));

      list.search('  contributor-z@example.org ');
      vi.advanceTimersByTime(PROJECT_ICLA_SEARCH_DEBOUNCE_MS);

      expect(listIclaSignatures).toHaveBeenLastCalledWith(PROJECT_UID, GROUP_ID, { searchTerm: 'contributor-z@example.org' });
      expect(list.view).toMatchObject({ rows: ['sig-z'], nextKey: null });
    });

    it('drops a next page still loading for the previous search', () => {
      vi.useFakeTimers();
      const list = create();
      const stale = new Subject<ProjectIclaSignaturePage>();
      listIclaSignatures.mockReturnValueOnce(stale.asObservable()).mockReturnValue(of(page([row('z')], null)));

      list.more();
      list.search('contributor-z');
      vi.advanceTimersByTime(PROJECT_ICLA_SEARCH_DEBOUNCE_MS);
      stale.next(page([row('old')], null));

      expect(list.view.rows).toEqual(['sig-z']);
    });

    it('drops the previous search’s next key while the new first page loads', () => {
      vi.useFakeTimers();
      const list = create();
      listIclaSignatures.mockReturnValue(new Subject<ProjectIclaSignaturePage>().asObservable());

      list.search('contributor-z');
      vi.advanceTimersByTime(PROJECT_ICLA_SEARCH_DEBOUNCE_MS);
      listIclaSignatures.mockClear();
      list.more();

      expect(list.view.nextKey).toBeNull();
      expect(listIclaSignatures).not.toHaveBeenCalled();
    });

    it('keeps a confirmed invalidation over a list that was loaded before it, or after the tab is reopened', () => {
      invalidations.set([{ signatureId: 'sig-a', reason: 'Covered by the company CCLA', invalidatedAt: '2026-05-01T00:00:00Z' }]);

      expect(create().statusOf('sig-a')).toMatchObject({ status: 'invalidated', invalidationReason: 'Covered by the company CCLA' });
    });

    it('does not open another invalidation while one is still in flight', () => {
      inFlight.set(new Set(['user-b']));
      const list = create();

      list.invalidate(row('a'));

      expect(openDialog).not.toHaveBeenCalled();
    });

    it('invalidates with the reason from the dialog, marks the row in place and confirms the email', () => {
      const list = create();
      listIclaSignatures.mockClear();

      list.invalidate(row('a'));
      dialogClose.next({ reason: 'Covered by the company CCLA' });

      expect(invalidateIcla).toHaveBeenCalledWith(
        PROJECT_UID,
        GROUP_ID,
        expect.objectContaining({ userId: 'user-a', signatureId: 'sig-a' }),
        'Covered by the company CCLA'
      );
      expect(list.statusOf('sig-a')).toMatchObject({ status: 'invalidated', invalidationReason: 'Covered by the company CCLA' });
      expect(list.view.rows).toEqual(['sig-a', 'sig-b']);
      expect(listIclaSignatures).not.toHaveBeenCalled();
      expect(addMessage).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: PROJECT_ICLA_SIGNATURES_COPY.invalidatedToast }));
    });

    it('sends nothing when the dialog is dismissed', () => {
      const list = create();

      list.invalidate(row('a'));
      dialogClose.next(null);

      expect(invalidateIcla).not.toHaveBeenCalled();
    });

    it('sends the write once even if the dialog emits close twice', () => {
      const list = create();

      list.invalidate(row('a'));
      dialogClose.next({ reason: 'Covered by the company CCLA' });
      dialogClose.next({ reason: 'Covered by the company CCLA' });

      expect(invalidateIcla).toHaveBeenCalledTimes(1);
    });

    it('keeps the row active and says why when EasyCLA refuses', () => {
      invalidateIcla.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
      const list = create();

      list.invalidate(row('a'));
      dialogClose.next({ reason: 'Covered by the company CCLA' });

      expect(list.statusOf('sig-a')?.status).toBe('active');
      expect(addMessage).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: PROJECT_ICLA_SIGNATURE_ERRORS.invalidateRejected }));
    });

    it('does not offer or open invalidation while impersonating', () => {
      impersonating.set(true);
      const list = create();

      list.invalidate(row('a'));

      expect(list.view.canInvalidate).toBe(false);
      expect(openDialog).not.toHaveBeenCalled();
    });

    it('opens the signed PDFs zip in a new tab for LF staff', () => {
      const tab = { opener: {}, closed: false, location: { href: '' }, close: vi.fn() };
      vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
      const list = create({ isLfStaff: true });

      list.downloadPdfs();

      expect(tab.opener).toBeNull();
      expect(tab.location.href).toBe('https://files.example.org/icla.zip');
    });

    it('still fills the new tab when the list is left before the link arrives', () => {
      const tab = { opener: {}, closed: false, location: { href: '' }, close: vi.fn() };
      vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
      const link = new Subject<{ url: string }>();
      getIclaSignedPdfs.mockReturnValue(link.asObservable());
      const fixture = createFixture({ isLfStaff: true });

      fixture.componentInstance.downloadPdfs();
      fixture.destroy();
      link.next({ url: 'https://files.example.org/icla.zip' });

      expect(tab.location.href).toBe('https://files.example.org/icla.zip');
    });

    it('says so, without fetching the link, when the browser blocks the new tab', () => {
      vi.spyOn(window, 'open').mockReturnValue(null);
      const list = create({ isLfStaff: true });

      list.downloadPdfs();

      expect(getIclaSignedPdfs).not.toHaveBeenCalled();
      expect(addMessage).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: PROJECT_ICLA_SIGNATURES_COPY.downloadFailed }));
    });

    it('does not fetch a download for someone who is not LF staff', () => {
      const open = vi.spyOn(window, 'open');
      const list = create({ isLfStaff: false });

      list.downloadPdfs();

      expect(open).not.toHaveBeenCalled();
      expect(getIclaSignedPdfs).not.toHaveBeenCalled();
    });

    it('closes the tab and says so when the download link is not https', () => {
      const tab = { opener: {}, closed: false, location: { href: '' }, close: vi.fn() };
      vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
      getIclaSignedPdfs.mockReturnValue(of({ url: 'http://files.example.org/icla.zip' }));
      const list = create({ isLfStaff: true });

      list.downloadPdfs();

      expect(tab.close).toHaveBeenCalled();
      expect(tab.location.href).toBe('');
      expect(addMessage).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: PROJECT_ICLA_SIGNATURES_COPY.downloadFailed }));
    });
  });

  describe('render', () => {
    const render = async (overrides: { iclaEnabled?: boolean; isLfStaff?: boolean } = {}): Promise<HTMLElement> => {
      const fixture = TestBed.createComponent(ProjectIclaSignaturesComponent);
      setInputs(fixture, overrides);
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    };
    const byTestId = (element: HTMLElement, id: string): HTMLElement | null => element.querySelector(`[data-testid="${id}"]`);

    it('shows an invalidated ICLA with its date, who invalidated it and the quoted reason', async () => {
      listIclaSignatures.mockReturnValue(
        of(
          page([
            row('a', {
              status: 'invalidated',
              invalidatedAt: '2026-04-02T09:00:00Z',
              invalidatedBy: 'project-admin',
              invalidationReason: 'Covered by the company CCLA',
            }),
          ])
        )
      );

      const element = await render();
      const status = byTestId(element, 'project-icla-signature-status-sig-a')?.textContent?.replace(/\s+/g, ' ');

      expect(status).toContain(PROJECT_ICLA_SIGNATURES_COPY.invalidated);
      expect(status).toContain('by project-admin');
      expect(byTestId(element, 'project-icla-signature-reason-sig-a')?.textContent).toBe('"Covered by the company CCLA"');
      expect(byTestId(element, 'project-icla-signature-invalidate-sig-a')).toBeNull();
    });

    it('offers Invalidate on an active row and Load more while EasyCLA has more', async () => {
      const element = await render();

      expect(byTestId(element, 'project-icla-signature-invalidate-sig-a')).not.toBeNull();
      expect(byTestId(element, 'project-icla-signatures-load-more')).not.toBeNull();
    });

    it('hides the downloads from someone who is not LF staff', async () => {
      const element = await render({ isLfStaff: false });

      expect(byTestId(element, 'project-icla-signatures-downloads')).toBeNull();
      expect(byTestId(element, 'project-icla-signature-download-sig-a')).toBeNull();
    });

    it('shows the downloads, with the CSV as a same-origin link, to LF staff', async () => {
      const element = await render({ isLfStaff: true });

      expect(byTestId(element, 'project-icla-signatures-download-pdfs')).not.toBeNull();
      expect(byTestId(element, 'project-icla-signatures-export-csv')?.getAttribute('href')).toBe('/csv');
      expect(byTestId(element, 'project-icla-signature-download-sig-a')).not.toBeNull();
    });

    it('says when there are no signed ICLAs', async () => {
      listIclaSignatures.mockReturnValue(of(page([])));

      const element = await render();

      expect(byTestId(element, 'project-icla-signatures-empty')?.textContent).toContain(PROJECT_ICLA_SIGNATURES_COPY.empty);
    });

    it('offers Load more, not the empty state, when a page is empty but EasyCLA has more', async () => {
      listIclaSignatures.mockReturnValue(of(page([], 'sig-z')));

      const element = await render();

      expect(byTestId(element, 'project-icla-signatures-load-more')).not.toBeNull();
      expect(byTestId(element, 'project-icla-signatures-empty')).toBeNull();
    });

    it('shows a date-only signed date as that calendar day in every timezone', async () => {
      listIclaSignatures.mockReturnValue(of(page([row('a', { signedOn: '2026-03-02' })])));

      const element = await render();

      expect(byTestId(element, 'project-icla-signature-sig-a')?.textContent).toContain('Mar 2, 2026');
    });

    it('keeps the list out of Session Replay', async () => {
      const element = await render();

      expect(byTestId(element, 'project-icla-signatures')?.getAttribute('data-dd-privacy')).toBe('mask');
    });

    it('says when the CLA Group has no Individual CLA', async () => {
      const element = await render({ iclaEnabled: false });

      expect(byTestId(element, 'project-icla-signatures-disabled')).not.toBeNull();
      expect(byTestId(element, 'project-icla-signatures-loading')).toBeNull();
    });
  });
});
